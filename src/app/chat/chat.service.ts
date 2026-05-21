import { Injectable, signal } from '@angular/core';
import { Client, IMessage } from '@stomp/stompjs';
import SockJS from 'sockjs-client';

import { ChatMessageDto } from './chat.types';

const WS_URL = 'http://localhost:8080/ws';
const CONVERSATION_KEY = 'chat-ws-poc:conversationId';
const SENDER_KEY = 'chat-ws-poc:senderId';

@Injectable({ providedIn: 'root' })
export class ChatService {
  readonly messages = signal<ChatMessageDto[]>([]);
  readonly connected = signal(false);

  readonly conversationId: string;
  readonly senderId: string;
  readonly senderName = 'Invitado';

  private client?: Client;
  private connecting = false;

  constructor() {
    this.conversationId = this.getOrCreate(CONVERSATION_KEY, () => crypto.randomUUID());
    this.senderId = this.getOrCreate(SENDER_KEY, () => `user-${Date.now()}`);
  }

  connect(): void {
    if (this.client || this.connecting) {
      return;
    }
    this.connecting = true;

    const client = new Client({
      webSocketFactory: () => new SockJS(WS_URL),
      reconnectDelay: 5000,
      heartbeatIncoming: 4000,
      heartbeatOutgoing: 4000,
      onConnect: () => {
        this.connected.set(true);
        client.subscribe(`/topic/conversation/${this.conversationId}`, (frame: IMessage) => {
          try {
            const msg = JSON.parse(frame.body) as ChatMessageDto;
            this.messages.update((list) => [...list, msg]);
          } catch {
            // ignorar payload no parseable
          }
        });
      },
      onWebSocketClose: () => this.connected.set(false),
      onStompError: () => this.connected.set(false),
    });

    client.activate();
    this.client = client;
  }

  send(content: string): void {
    const text = content.trim();
    if (!text || !this.client?.connected) {
      return;
    }
    const payload: ChatMessageDto = {
      senderId: this.senderId,
      senderName: this.senderName,
      content: text,
    };
    this.client.publish({
      destination: `/app/chat/${this.conversationId}/sendMessage`,
      body: JSON.stringify(payload),
    });
  }

  private getOrCreate(key: string, factory: () => string): string {
    const existing = sessionStorage.getItem(key);
    if (existing) {
      return existing;
    }
    const value = factory();
    sessionStorage.setItem(key, value);
    return value;
  }
}
