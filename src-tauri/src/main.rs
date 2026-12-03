#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if let [_, flag, address, session, token] = args.as_slice()
        && flag == "--mcp-stdio"
    {
        let connection = (address.clone(), session.clone(), token.clone());
        ui_designer_lib::mcp::relay::serve(move || Ok(connection.clone()));
        return;
    }
    if let [_, flag] = args.as_slice()
        && flag == "--mcp"
    {
        ui_designer_lib::mcp::relay::serve(ui_designer_lib::mcp::external::connection);
        return;
    }
    ui_designer_lib::run()
}
