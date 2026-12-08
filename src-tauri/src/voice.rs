use serde::Serialize;
use tauri::{AppHandle, Manager};

#[derive(Clone, Serialize)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum VoiceEvent {
    Text { text: String, done: bool },
    Error { message: String },
    End,
}

#[tauri::command]
pub async fn voice_available() -> bool {
    cfg!(target_os = "macos")
}

#[tauri::command]
pub async fn voice_start(app: AppHandle) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    return mac::start(app).await;
    #[cfg(not(target_os = "macos"))]
    {
        let _ = app;
        Err("Dictation is only available on macOS.".into())
    }
}

#[tauri::command]
pub async fn voice_stop(app: AppHandle) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        let handle = app.clone();
        app.run_on_main_thread(move || mac::stop(&handle))
            .map_err(|error| error.to_string())?;
    }
    #[cfg(not(target_os = "macos"))]
    let _ = app;
    Ok(())
}

#[cfg(target_os = "macos")]
mod mac {
    use std::cell::RefCell;
    use std::ptr::NonNull;
    use std::sync::Mutex;
    use std::sync::atomic::{AtomicU64, Ordering};

    use block2::RcBlock;
    use objc2::rc::Retained;
    use objc2::runtime::Bool;
    use objc2::{class, msg_send, sel};
    use objc2_avf_audio::{AVAudioEngine, AVAudioPCMBuffer, AVAudioTime};
    use objc2_foundation::{NSError, NSString};
    use objc2_speech::{
        SFSpeechAudioBufferRecognitionRequest, SFSpeechRecognitionResult, SFSpeechRecognitionTask,
        SFSpeechRecognizer, SFSpeechRecognizerAuthorizationStatus,
    };
    use tauri::{AppHandle, Emitter, Manager};
    use tokio::sync::oneshot;

    use super::VoiceEvent;

    #[link(name = "AVFoundation", kind = "framework")]
    unsafe extern "C" {
        static AVMediaTypeAudio: &'static NSString;
    }

    struct Session {
        id: u64,
        engine: Retained<AVAudioEngine>,
        request: Retained<SFSpeechAudioBufferRecognitionRequest>,
        task: Retained<SFSpeechRecognitionTask>,
        _recognizer: Retained<SFSpeechRecognizer>,
    }

    static SESSION: AtomicU64 = AtomicU64::new(0);

    thread_local! {
        static ACTIVE: RefCell<Option<Session>> = const { RefCell::new(None) };
    }

    pub async fn start(app: AppHandle) -> Result<(), String> {
        let bundled = std::env::current_exe()
            .is_ok_and(|path| path.to_string_lossy().contains(".app/Contents/MacOS/"));
        if !bundled {
            return Err("Dictation needs the app bundle: macOS attributes the microphone to the terminal that runs `yarn tauri dev` and closes the app. Test it with `yarn tauri build --debug --bundles app`.".into());
        }
        let (sender, speech) = oneshot::channel();
        {
            let sender = Mutex::new(Some(sender));
            let block = RcBlock::new(move |status: SFSpeechRecognizerAuthorizationStatus| {
                if let Some(sender) = sender.lock().unwrap().take() {
                    let _ =
                        sender.send(status == SFSpeechRecognizerAuthorizationStatus::Authorized);
                }
            });
            unsafe { SFSpeechRecognizer::requestAuthorization(&block) };
        }
        if !speech.await.unwrap_or(false) {
            return Err("Speech recognition is not allowed. Turn on Esquo in System Settings › Privacy & Security › Speech Recognition.".into());
        }
        let (sender, microphone) = oneshot::channel();
        {
            let sender = Mutex::new(Some(sender));
            let block = RcBlock::new(move |granted: Bool| {
                if let Some(sender) = sender.lock().unwrap().take() {
                    let _ = sender.send(granted.as_bool());
                }
            });
            let _: () = unsafe {
                msg_send![class!(AVCaptureDevice), requestAccessForMediaType: AVMediaTypeAudio, completionHandler: &*block]
            };
        }
        if !microphone.await.unwrap_or(false) {
            return Err("Microphone access is not allowed. Turn on Esquo in System Settings › Privacy & Security › Microphone.".into());
        }
        let (sender, started) = oneshot::channel();
        let handle = app.clone();
        app.run_on_main_thread(move || {
            let _ = sender.send(begin(handle));
        })
        .map_err(|error| error.to_string())?;
        started.await.map_err(|error| error.to_string())?
    }

    fn begin(app: AppHandle) -> Result<(), String> {
        let id = SESSION.fetch_add(1, Ordering::SeqCst) + 1;
        if let Some(session) = ACTIVE.with(|active| active.borrow_mut().take()) {
            unsafe {
                session.engine.stop();
                session.engine.inputNode().removeTapOnBus(0);
                session.task.cancel();
            }
        }
        unsafe {
            let recognizer = SFSpeechRecognizer::new();
            if !recognizer.isAvailable() {
                return Err("Speech recognition is unavailable right now.".into());
            }
            let request = SFSpeechAudioBufferRecognitionRequest::new();
            request.setShouldReportPartialResults(true);
            if recognizer.supportsOnDeviceRecognition() {
                request.setRequiresOnDeviceRecognition(true);
            }
            if msg_send![&*request, respondsToSelector: sel!(setAddsPunctuation:)] {
                request.setAddsPunctuation(true);
            }
            let engine = AVAudioEngine::new();
            let input = engine.inputNode();
            let format = input.outputFormatForBus(0);
            if format.sampleRate() == 0.0 || format.channelCount() == 0 {
                return Err("No microphone found.".into());
            }
            let tap_request = request.clone();
            let tap = RcBlock::new(
                move |buffer: NonNull<AVAudioPCMBuffer>, _: NonNull<AVAudioTime>| {
                    tap_request.appendAudioPCMBuffer(buffer.as_ref());
                },
            );
            input.installTapOnBus_bufferSize_format_block(
                0,
                1024,
                Some(&format),
                RcBlock::as_ptr(&tap),
            );
            let handler = RcBlock::new(
                move |result: *mut SFSpeechRecognitionResult, error: *mut NSError| {
                    if SESSION.load(Ordering::SeqCst) != id {
                        return;
                    }
                    let mut done = false;
                    if let Some(result) = result.as_ref() {
                        done = result.isFinal();
                        let text = result.bestTranscription().formattedString().to_string();
                        let _ = app.emit("voice", VoiceEvent::Text { text, done });
                    }
                    if let Some(error) = error.as_ref() {
                        done = true;
                        if ![203, 216, 301, 1110].contains(&error.code()) {
                            let _ = app.emit(
                                "voice",
                                VoiceEvent::Error {
                                    message: error.localizedDescription().to_string(),
                                },
                            );
                        }
                    }
                    if !done {
                        return;
                    }
                    let _ = app.emit("voice", VoiceEvent::End);
                    let _ = app.run_on_main_thread(move || {
                        ACTIVE.with(|active| {
                            let mut active = active.borrow_mut();
                            if active.as_ref().is_some_and(|session| session.id == id) {
                                *active = None;
                            }
                        })
                    });
                },
            );
            let task = recognizer.recognitionTaskWithRequest_resultHandler(&request, &handler);
            engine.prepare();
            if let Err(error) = engine.startAndReturnError() {
                engine.inputNode().removeTapOnBus(0);
                task.cancel();
                return Err(error.localizedDescription().to_string());
            }
            ACTIVE.with(|active| {
                *active.borrow_mut() = Some(Session {
                    id,
                    engine,
                    request,
                    task,
                    _recognizer: recognizer,
                });
            });
        }
        Ok(())
    }

    pub fn stop(app: &AppHandle) {
        let running = ACTIVE.with(|active| {
            let active = active.borrow();
            let Some(session) = active.as_ref() else {
                return false;
            };
            unsafe {
                session.engine.stop();
                session.engine.inputNode().removeTapOnBus(0);
                session.request.endAudio();
            }
            true
        });
        if !running {
            let _ = app.emit("voice", VoiceEvent::End);
        }
    }
}
