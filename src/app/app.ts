import { Component, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { ChatBubbleComponent } from './chat/chat-bubble.component';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, ChatBubbleComponent],
  templateUrl: './app.html',
  styleUrl: './app.scss'
})
export class App {
  protected readonly title = signal('chat-ws-poc');
}
