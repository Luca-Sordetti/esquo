use std::io::{BufRead, BufReader, Write};
use std::net::TcpStream;

use serde_json::{Value, json};

pub fn serve(connection: impl Fn() -> std::io::Result<(String, String, String)>) {
    let mut stdout = std::io::stdout();
    for line in std::io::stdin().lock().lines() {
        let Ok(line) = line else { break };
        let Ok(message) = serde_json::from_str::<Value>(&line) else {
            continue;
        };
        let Some(id) = message.get("id").cloned() else {
            continue;
        };
        let exchange = || -> std::io::Result<Value> {
            let (address, session, token) = connection()?;
            let request = json!({ "session": session, "token": token, "method": message["method"], "params": message["params"] });
            let mut stream = TcpStream::connect(address)?;
            writeln!(stream, "{request}")?;
            let mut reply = String::new();
            BufReader::new(stream).read_line(&mut reply)?;
            serde_json::from_str(&reply).map_err(std::io::Error::other)
        };
        let mut reply = exchange().unwrap_or_else(|error| json!({ "error": { "code": -32000, "message": format!("The design app is not reachable: {error}") } }));
        reply["jsonrpc"] = json!("2.0");
        reply["id"] = id;
        if writeln!(stdout, "{reply}")
            .and_then(|_| stdout.flush())
            .is_err()
        {
            break;
        }
    }
}
