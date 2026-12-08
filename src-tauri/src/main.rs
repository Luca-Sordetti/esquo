#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[tauri_runtime_cef::cef_entry_point]
fn main() {
    let args: Vec<String> = std::env::args().collect();
    if let [_, flag, address, session, token] = args.as_slice()
        && flag == "--mcp-stdio"
    {
        let connection = (address.clone(), session.clone(), token.clone());
        esquo_lib::mcp::relay::serve(move || Ok(connection.clone()));
        return;
    }
    if let [_, flag] = args.as_slice()
        && flag == "--mcp"
    {
        esquo_lib::mcp::relay::serve(esquo_lib::mcp::external::connection);
        return;
    }
    esquo_lib::run()
}
