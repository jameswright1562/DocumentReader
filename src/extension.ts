import * as vscode from "vscode";
import WebSocket from "ws";

// Simple request/response shapes for messages coming from the server
interface WsRequest {
  id?: string | number;
  method: string;
  params?: any;
}

interface WsResponse {
  id?: string | number;
  result?: any;
  error?: string;
}

let socket: WebSocket | undefined;
let reconnectTimer: NodeJS.Timeout | undefined;

function getWsUrl(): string {
  return vscode.workspace
    .getConfiguration()
    .get<string>("docStreamer.websocketUrl", "ws://localhost:3001/vscode");
}

function connect(): void {
  if (socket && socket.readyState === WebSocket.OPEN) {
    return;
  }

  const url = getWsUrl();

  try {
    socket = new WebSocket(url);
  } catch (error) {
    console.error("[doc-streamer] websocket constructor failed", error);
    scheduleReconnect();
    return;
  }

  socket.on("open", () => {
    console.log(`[doc-streamer] connected to ${url}`);
    sendAllOpenDocuments();
  });

  // Handle incoming requests from the WebSocket server
  socket.on("message", raw => {
    try {
      const data = JSON.parse(raw.toString()) as WsRequest;

      if (data && data.method === "getOpenDocuments") {
        const docs = vscode.workspace.textDocuments
          .filter(shouldSendDocument)
          .map(serializeDocument);

        const res: WsResponse = { id: data.id, result: docs };
        send(res);
      }
    } catch (err) {
      console.error("[doc-streamer] failed to handle incoming message", err);
    }
  });

  socket.on("close", () => {
    console.log("[doc-streamer] websocket closed");
    scheduleReconnect();
  });

  socket.on("error", err => {
    console.error("[doc-streamer] websocket error", err);
  });
}

function scheduleReconnect(): void {
  if (reconnectTimer) {
    return;
  }

  reconnectTimer = setTimeout(() => {
    reconnectTimer = undefined;
    connect();
  }, 3000);
}

function send(payload: unknown): void {
  if (!socket || socket.readyState !== WebSocket.OPEN) {
    return;
  }

  socket.send(JSON.stringify(payload));
}

function shouldSendDocument(doc: vscode.TextDocument): boolean {
  if (doc.isUntitled) {
    return true;
  }

  if (doc.uri.scheme !== "file") {
    return false;
  }

  if (doc.getText().length > 2_000_000) {
    return false;
  }

  return true;
}

function serializeDocument(doc: vscode.TextDocument) {
  return {
    uri: doc.uri.toString(),
    fileName: doc.fileName,
    languageId: doc.languageId,
    version: doc.version,
    isDirty: doc.isDirty,
    isUntitled: doc.isUntitled,
    text: doc.getText(),
  };
}

function sendDocument(doc: vscode.TextDocument, event: string): void {
  if (!shouldSendDocument(doc)) {
    return;
  }

  send({
    type: event,
    timestamp: new Date().toISOString(),
    document: serializeDocument(doc),
  });
}

function sendAllOpenDocuments(): void {
  for (const doc of vscode.workspace.textDocuments) {
    sendDocument(doc, "document.snapshot");
  }
}

export function activate(context: vscode.ExtensionContext): void {
  connect();

  context.subscriptions.push(
    vscode.commands.registerCommand("docStreamer.sendAllOpenDocuments", () => {
      sendAllOpenDocuments();
      vscode.window.showInformationMessage("Sent all open text documents.");
    })
  );

  context.subscriptions.push(
    vscode.workspace.onDidOpenTextDocument(doc => {
      sendDocument(doc, "document.opened");
    })
  );

  context.subscriptions.push(
    vscode.workspace.onDidChangeTextDocument(event => {
      sendDocument(event.document, "document.changed");
    })
  );

  context.subscriptions.push(
    vscode.workspace.onDidSaveTextDocument(doc => {
      sendDocument(doc, "document.saved");
    })
  );

  context.subscriptions.push(
    vscode.workspace.onDidCloseTextDocument(doc => {
      send({
        type: "document.closed",
        timestamp: new Date().toISOString(),
        document: {
          uri: doc.uri.toString(),
          fileName: doc.fileName,
        },
      });
    })
  );
}

export function deactivate(): void {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
  }

  socket?.close();
}
