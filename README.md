# Document WebSocket Streamer

A VS Code extension that streams open text documents and change events to a WebSocket endpoint.

## Installation

1. Open `c:\code\doc-websocket-streamer` in VS Code.
2. Run `npm install`.
3. Run the `Compile` task or `npm run compile`.
4. Launch the extension in the Extension Development Host.

## Configuration

- `docStreamer.websocketUrl`: WebSocket URL for document events. Default: `ws://localhost:3001/vscode`

## Commands

- `Send All Open Documents`: Sends a snapshot of all currently open text documents.

## Example server

```ts
import { WebSocketServer } from "ws";

const wss = new WebSocketServer({ port: 3001, path: "/vscode" });

wss.on("connection", ws => {
  console.log("VS Code connected");
  ws.on("message", raw => {
    const payload = JSON.parse(raw.toString());
    console.log(payload.type, payload.document?.fileName);
  });
});
```
