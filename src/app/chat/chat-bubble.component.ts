import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import { ChatService } from './chat.service';
import { ChatMessageDto, MessageType } from './chat.types';

@Component({
  selector: 'app-chat-bubble',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './chat-bubble.component.html',
  styleUrl: './chat-bubble.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatBubbleComponent {
  private readonly chat = inject(ChatService);
  private readonly scrollHost = viewChild<ElementRef<HTMLDivElement>>('scrollHost');

  protected readonly open = signal(false);
  protected readonly draft = signal('');
  protected readonly connected = this.chat.connected;
  protected readonly senderId = this.chat.senderId;

  protected readonly visibleMessages = computed(() =>
    this.chat
      .messages()
      .filter((m) => m.type !== MessageType.TYPING && m.type !== MessageType.LEAVE),
  );

  constructor() {
    effect(() => {
      this.visibleMessages();
      if (!this.open()) {
        return;
      }
      queueMicrotask(() => {
        const el = this.scrollHost()?.nativeElement;
        if (el) {
          el.scrollTop = el.scrollHeight;
        }
      });
    });
  }

  protected toggle(): void {
    const next = !this.open();
    this.open.set(next);
    if (next) {
      this.chat.connect();
    }
  }

  protected close(): void {
    this.open.set(false);
  }

  protected onSubmit(event: Event): void {
    event.preventDefault();
    const text = this.draft().trim();
    if (!text) {
      return;
    }
    this.chat.send(text);
    this.draft.set('');
  }

  protected isMine(msg: ChatMessageDto): boolean {
    return msg.senderId === this.senderId;
  }

  protected bubbleClass(msg: ChatMessageDto): string {
    if (this.isMine(msg)) {
      return 'bubble mine';
    }
    if (msg.type === MessageType.AGENT) {
      return 'bubble theirs agent';
    }
    if (msg.type === MessageType.BOT) {
      return 'bubble theirs bot';
    }
    return 'bubble theirs';
  }

  protected trackById(_index: number, msg: ChatMessageDto): string {
    return msg.id ?? `${msg.senderId}-${msg.timestamp ?? _index}`;
  }
}
