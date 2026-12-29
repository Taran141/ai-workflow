import { Injectable } from "@angular/core";
import { BehaviorSubject, Observable } from "rxjs";
import { io, Socket } from "socket.io-client";
import { appConfig } from "../config/app-config";
import { AuthStateService } from "./auth-state.service";
import { SessionService } from "./session.service";

@Injectable({ providedIn: "root" })
export class SocketService {
  private socket?: Socket;
  private readonly listeners = new Map<string, Set<(payload: unknown) => void>>();
  private readonly joinedWorkflows = new Set<string>();
  private retriedAuth = false;
  private readonly connectedSubject = new BehaviorSubject(false);
  readonly connected$ = this.connectedSubject.asObservable();

  constructor(
    private readonly authState: AuthStateService,
    private readonly session: SessionService
  ) {}

  connect() {
    if (this.socket || !this.authState.token) {
      return;
    }
    this.socket = io(appConfig.socketUrl || window.location.origin, {
      autoConnect: true,
      reconnection: true,
      // WebSocket only: HTTP long-polling would need sticky sessions once the backend runs on several servers.
      transports: ["websocket"],
      // A callback (not a fixed value) so every reconnect sends the current, possibly refreshed, access token.
      auth: (callback) => callback({ token: this.authState.token })
    });

    // Rooms belong to a single server-side connection, so rejoin them after every (re)connect.
    this.socket.on("connect", () => {
      this.retriedAuth = false;
      this.connectedSubject.next(true);
      this.joinedWorkflows.forEach((workflowId) => this.socket?.emit("workflow:join", workflowId));
    });

    // The server drops connections when the user's role changes; Socket.IO does not reconnect by itself then.
    // Refreshing first brings the new role along.
    this.socket.on("disconnect", (reason) => {
      this.connectedSubject.next(false);
      if (reason !== "io server disconnect") return;
      const reconnect = () => this.socket?.connect();
      this.session.refresh().subscribe({ next: reconnect, error: reconnect });
    });

    // A reconnect after the access token expired is rejected and not retried by Socket.IO itself:
    // refresh the token and try once more.
    this.socket.on("connect_error", (error) => {
      if (error.message !== "Unauthorized" || this.socket?.active || this.retriedAuth) {
        return;
      }
      this.retriedAuth = true;
      this.session.refresh().subscribe({ next: () => this.socket?.connect(), error: () => undefined });
    });

    this.listeners.forEach((handlers, eventName) => {
      handlers.forEach((handler) => this.socket?.on(eventName, handler));
    });
  }

  disconnect() {
    this.socket?.disconnect();
    this.socket = undefined;
    this.joinedWorkflows.clear();
  }

  joinWorkflow(workflowId: string) {
    this.joinedWorkflows.add(workflowId);
    if (this.socket?.connected) {
      this.socket.emit("workflow:join", workflowId);
    }
  }

  leaveWorkflow(workflowId: string) {
    this.joinedWorkflows.delete(workflowId);
    if (this.socket?.connected) {
      this.socket.emit("workflow:leave", workflowId);
    }
  }

  on<T>(eventName: string): Observable<T> {
    return new Observable<T>((subscriber) => {
      const handler = (payload: unknown) => subscriber.next(payload as T);
      if (!this.listeners.has(eventName)) {
        this.listeners.set(eventName, new Set());
      }
      this.listeners.get(eventName)!.add(handler);
      this.socket?.on(eventName, handler);

      return () => {
        this.listeners.get(eventName)?.delete(handler);
        this.socket?.off(eventName, handler);
      };
    });
  }
}
