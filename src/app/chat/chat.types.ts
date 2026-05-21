export enum MessageType {
  CHAT = 'CHAT',
  AGENT = 'AGENT',
  BOT = 'BOT',
  TYPING = 'TYPING',
  LEAVE = 'LEAVE',
}

export interface ChatMessageDto {
  id?: string;
  conversationId?: string;
  senderId: string;
  senderName: string;
  content?: string;
  type?: MessageType;
  timestamp?: string;
  genesysMessageId?: string;
}
