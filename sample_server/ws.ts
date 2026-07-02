import { WebSocketServer } from "ws";

const wss = new WebSocketServer({ port: 3001, path: "/vscode" });

wss.on("connection", ws => {
  console.log("VS Code connected");
  ws.on("message", raw => {
    const payload = JSON.parse(raw.toString());
    console.log(payload.type, payload.document?.fileName, payload.document?.text);
  });
});