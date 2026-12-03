use std::collections::VecDeque;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde_json::Value;
use tauri::{AppHandle, Manager};
use tokio::sync::Notify;

use super::TurnContext;
use crate::Paths;
use crate::doc::store::Projects;

pub type Outcome = Result<Vec<String>, String>;

#[derive(Default)]
pub struct State {
    applied: VecDeque<(usize, Value, Outcome)>,
    started: usize,
    finished: usize,
    calls: usize,
    taken: usize,
}

#[derive(Default)]
pub struct Stream {
    state: Mutex<State>,
    done: Notify,
}

struct Partial {
    index: u64,
    block: usize,
    json: String,
    scanned: usize,
    depth: usize,
    start: Option<usize>,
    string: bool,
    escape: bool,
}

pub struct Streamer {
    app: AppHandle,
    turn: TurnContext,
    stream: Arc<Stream>,
    partial: Option<Partial>,
}

impl Streamer {
    pub fn new(app: AppHandle, turn: TurnContext) -> Option<Self> {
        let stream = turn.stream.clone()?;
        Some(Self {
            app,
            turn,
            stream,
            partial: None,
        })
    }

    pub fn start(&mut self, index: u64) {
        let block = {
            let mut state = self.stream.state.lock().expect("stream poisoned");
            state.started += 1;
            state.started
        };
        self.partial = Some(Partial {
            index,
            block,
            json: String::new(),
            scanned: 0,
            depth: 0,
            start: None,
            string: false,
            escape: false,
        });
    }

    pub fn delta(&mut self, index: u64, chunk: &str) {
        let Some(partial) = self
            .partial
            .as_mut()
            .filter(|partial| partial.index == index)
        else {
            return;
        };
        partial.json.push_str(chunk);
        let mut ops = Vec::new();
        let bytes = partial.json.as_bytes();
        for position in partial.scanned..bytes.len() {
            let byte = bytes[position];
            if partial.string {
                match (partial.escape, byte) {
                    (true, _) => partial.escape = false,
                    (false, b'\\') => partial.escape = true,
                    (false, b'"') => partial.string = false,
                    _ => {}
                }
                continue;
            }
            match byte {
                b'"' => partial.string = true,
                b'{' | b'[' => {
                    partial.depth += 1;
                    if byte == b'{' && partial.depth == 3 {
                        partial.start = Some(position);
                    }
                }
                b'}' | b']' => {
                    if byte == b'}' && partial.depth == 3 {
                        if let Some(start) = partial.start.take() {
                            ops.push(partial.json[start..=position].to_string());
                        }
                    }
                    partial.depth = partial.depth.saturating_sub(1);
                }
                _ => {}
            }
        }
        partial.scanned = bytes.len();
        let block = partial.block;
        for op in ops {
            let Ok(op) = serde_json::from_str::<Value>(&op) else {
                continue;
            };
            let mut state = self.stream.state.lock().expect("stream poisoned");
            if state.taken >= block {
                return;
            }
            let paths = self.app.state::<Paths>();
            let Ok(project) = self
                .app
                .state::<Projects>()
                .get(&paths.data, &self.turn.project_id)
            else {
                return;
            };
            let report = crate::mcp::tools::edit(&project, &self.turn, vec![op.clone()]);
            let outcome = match (
                report.applied.into_iter().next(),
                report.failed.into_iter().next(),
            ) {
                (Some(applied), _) => Ok(applied.ids),
                (None, Some(failed)) => Err(failed.error),
                (None, None) => Err("Invalid op".to_string()),
            };
            state.applied.push_back((block, op, outcome));
        }
    }

    pub fn stop(&mut self, index: u64) {
        let Some(partial) = self.partial.take_if(|partial| partial.index == index) else {
            return;
        };
        self.stream.state.lock().expect("stream poisoned").finished = partial.block;
        self.stream.done.notify_waiters();
    }
}

pub async fn take(stream: &Stream) -> Vec<(Value, Outcome)> {
    let call = {
        let mut state = stream.state.lock().expect("stream poisoned");
        state.calls += 1;
        state.calls
    };
    let deadline = tokio::time::Instant::now() + Duration::from_secs(5);
    loop {
        let done = stream.done.notified();
        if stream.state.lock().expect("stream poisoned").finished >= call {
            break;
        }
        if tokio::time::timeout_at(deadline, done).await.is_err() {
            break;
        }
    }
    let mut state = stream.state.lock().expect("stream poisoned");
    state.taken = state.taken.max(call);
    let mut taken = Vec::new();
    while let Some((block, ..)) = state.applied.front() {
        if *block > call {
            break;
        }
        let (block, op, outcome) = state.applied.pop_front().expect("front exists");
        if block == call {
            taken.push((op, outcome));
        }
    }
    taken
}
