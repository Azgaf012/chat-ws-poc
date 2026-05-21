# Especificación de Conexión WebSocket — `omn-msa-chat-inhouse-poc`

> **Versión:** 1.0
> **Fecha:** 2026-05-21
> **Audiencia:** Equipo Frontend (contrato técnico de integración)
> **Alcance:** Únicamente especificación de conexión, destinos STOMP y contrato de payloads. **No incluye código de cliente.** Para un tutorial de implementación en Angular, ver `WEBSOCKET-CONNECTION-GUIDE.md`.

---

## 1. Resumen

El backend expone un canal **WebSocket sobre STOMP** para mensajería de chat en tiempo real entre usuarios finales y agentes (Genesys Cloud). El cliente debe:

1. Resolver/crear la conversación vía REST.
2. Abrir la conexión STOMP al endpoint `/ws`.
3. Suscribirse al topic de la conversación.
4. Publicar mensajes al destino de aplicación correspondiente.

---

## 2. Pre-requisitos REST

Endpoints expuestos por `ConversationController` (`/api/conversations`). El frontend normalmente los invoca **antes** de abrir el WebSocket para obtener/validar el `conversationId`.

| Método | Path | Descripción |
|--------|------|-------------|
| `GET`  | `/api/conversations/user/{userId}` | Lista conversaciones de un usuario. |
| `GET`  | `/api/conversations/{conversationId}` | Detalle de una conversación. |
| `POST` | `/api/conversations/{conversationId}/close?closedBy={userId}` | Cierra la conversación. Dispara notificación WS al topic de la conversación. |

> **CORS REST** (de `application.yml` → `cors.allowed-origins`): `http://localhost:4200`, `http://localhost:3000`, `https://desarrollo-omnicanalidadcanales.pichincha.com`.

---

## 3. Endpoint de Conexión WebSocket

| Atributo | Valor |
|----------|-------|
| URL base | `http://{host}:{port}/ws` |
| Puerto por defecto | `8080` |
| Sub-protocolo | **STOMP 1.2** |
| Transportes soportados | **SockJS** (recomendado) y **WebSocket nativo** (`ws://` / `wss://`) |
| `allowedOriginPatterns` | `*` (no restringido a nivel WS) |
| Autenticación | No requerida a nivel de handshake (el backend identifica al usuario por el payload `senderId` / `senderName`) |

### URLs por entorno

> Los hosts reales los completa DevOps; el contrato del path (`/ws`) es invariante.

| Entorno | URL sugerida |
|---------|--------------|
| Local / Dev | `http://localhost:8080/ws` |
| Staging | `https://{staging-host}/ws` |
| Producción | `https://{prod-host}/ws` |

> Si se usa SockJS, la URL debe ser `http(s)://`. Si se usa WebSocket nativo, debe ser `ws(s)://`.

---

## 4. Prefijos del Broker STOMP

Configurados en `WebSocketConfig.configureMessageBroker`:

| Prefijo | Dirección | Uso |
|---------|-----------|-----|
| `/app`   | Cliente → Servidor | Destinos manejados por `@MessageMapping` en controladores. |
| `/topic` | Servidor → Cliente | Broadcast a todos los suscriptores de un topic. |
| `/queue` | Servidor → Cliente | Reservado (broker simple en memoria). |
| `/user`  | Servidor → Cliente | Mensajes dirigidos a un usuario específico (no usado actualmente). |

Broker: **Simple Broker en memoria** (no externo, no persistente).

---

## 5. Matriz de Destinos

| Destino | Dirección | Variable de ruta | Payload | Propósito | Origen en código |
|---------|-----------|------------------|---------|-----------|-------------------|
| `/app/chat/{conversationId}/sendMessage` | Cliente → Servidor | `conversationId` (UUID) | `ChatMessageDto` (envío) | Enviar mensaje de chat. El servidor lo procesa, lo reenvía a Genesys y hace broadcast al topic. | `ChatController.sendMessage` |
| `/app/chat/{conversationId}/typing` | Cliente → Servidor | `conversationId` | `ChatMessageDto` (envío, `type=TYPING`) | Indicador "está escribiendo…". | `ChatController.userTyping` |
| `/topic/conversation/{conversationId}` | Servidor → Cliente | `conversationId` | `ChatMessageDto` (completo) | Recibe **todos** los eventos de la conversación: mensajes de usuario (`CHAT`), de agente humano (`AGENT`), de bot (`BOT`), indicadores (`TYPING`), salida (`LEAVE`) y notificación de cierre. | `ChatController` (`@SendTo`), `ConversationNotifierImpl`, `WebSocketEventListener`, `MessageProcessorHelper` |

> **Regla:** El frontend debe suscribirse a **un único topic por conversación**: `/topic/conversation/{conversationId}`. Toda la mensajería de esa conversación llega por ahí.

---

## 6. Contrato de Payload — `ChatMessageDto`

Estructura única usada en **envío** y **recepción** (`com.pichincha.websocketchatproject.dto.ChatMessageDto`).

| Campo | Tipo | Requerido al ENVIAR | Generado por el SERVIDOR | Descripción |
|-------|------|---------------------|--------------------------|-------------|
| `id` | `string` (UUID) | ❌ | ✅ | Identificador único del mensaje. |
| `conversationId` | `string` (UUID) | ❌ (viene en la ruta) | ✅ | Se inyecta desde `@DestinationVariable`. |
| `senderId` | `string` | ✅ | — | Identificador del emisor (usuario o agente). |
| `senderName` | `string` | ✅ | — | Nombre visible del emisor. |
| `content` | `string` | ✅ (excepto `TYPING`) | — | Texto del mensaje. |
| `type` | `MessageType` (enum) | ⚠️ Opcional (default según destino) | A veces | Ver §7. |
| `timestamp` | `string` ISO-8601 `LocalDateTime` (ej. `2026-05-21T14:32:10.123`) | ❌ | ✅ | Hora en zona del servidor, sin offset. |
| `genesysMessageId` | `string` | ❌ | ✅ | **Uso interno**, vinculación con Genesys Cloud. El frontend **no debe enviarlo ni depender de él**. |

### Payload mínimo de envío (`/app/chat/{conversationId}/sendMessage`)

```json
{
  "senderId": "user-1754496454065",
  "senderName": "Juan Pérez",
  "content": "Hola, necesito ayuda con mi cuenta"
}
```

### Payload completo recibido (`/topic/conversation/{conversationId}`)

```json
{
  "id": "8b1a8a0e-1c5e-4d6a-9d6a-7f1b3a1c2e44",
  "conversationId": "554ccd33-9da5-44e5-bba8-8d3249c490d3",
  "senderId": "user-1754496454065",
  "senderName": "Juan Pérez",
  "content": "Hola, necesito ayuda con mi cuenta",
  "type": "CHAT",
  "timestamp": "2026-05-21T14:32:10.123",
  "genesysMessageId": "genesys-abc-123"
}
```

### Payload de indicador de escritura (`/app/chat/{conversationId}/typing`)

```json
{
  "senderId": "user-1754496454065",
  "senderName": "Juan Pérez",
  "type": "TYPING"
}
```

---

## 7. Enum `MessageType`

Valores válidos del campo `type` (paquete `com.pichincha.websocketchatproject.domain.enums.MessageType`):

| Valor | Significado | Origen típico |
|-------|-------------|----------------|
| `CHAT`   | Mensaje normal de un usuario final. | Cliente WS (usuario). |
| `AGENT`  | Mensaje de un agente humano. | Servidor (webhook Genesys). |
| `BOT`    | Mensaje de bot conversacional. | Servidor (webhook Genesys). |
| `TYPING` | Indicador "está escribiendo…". Sin `content`. | Cliente o servidor. |
| `LEAVE`  | Usuario abandonó la conversación. Generado automáticamente al desconectar la sesión WS. | Servidor (`WebSocketEventListener`). |

> El frontend debe **renderizar `CHAT`/`AGENT`/`BOT`** como mensajes y tratar `TYPING`/`LEAVE` como eventos de UI (no como burbujas de chat).

---

## 8. Eventos de Ciclo de Vida

| Evento | Trigger | Resultado |
|--------|---------|-----------|
| **Conexión establecida** | `SessionConnectedEvent` STOMP. | Log en servidor. No envía mensaje al cliente. |
| **Desconexión** | `SessionDisconnectEvent` STOMP. | Si la sesión tenía `username` y `conversationId` en atributos, el servidor publica un `ChatMessageDto` con `type=LEAVE` al topic de la conversación (ver `WebSocketEventListener`). |
| **Cierre de conversación** | `POST /api/conversations/{id}/close`. | El servidor notifica al topic vía `ConversationNotifier`. |

---

## 9. CORS, Cifrado y Operativa

### 9.1 CORS WebSocket
- `allowedOriginPatterns = "*"` en `/ws`. **No** se requiere lista blanca para el handshake WS.
- El CORS de REST sí está restringido (ver §2).

### 9.2 Cifrado HTTP (`lib-encrypt-http-sb3`)
El backend aplica cifrado HTTP a las rutas REST por defecto. Las rutas excluidas (de `application.yml` → `encrypt.exclusion.uri`) son:
`actuator`, `swagger`, `api-docs`, `csrf`, `api/genesys/webhook`.

> El tráfico **WebSocket (`/ws`) no pasa por el filtro de cifrado**, por lo que los payloads STOMP viajan en JSON plano (asegurar `wss://` en producción mediante TLS de transporte).

### 9.3 Heartbeat y reconexión (recomendaciones de cliente)

| Parámetro | Valor sugerido |
|-----------|----------------|
| `reconnectDelay` | `5000 ms` |
| `heartbeatIncoming` | `4000 ms` |
| `heartbeatOutgoing` | `4000 ms` |

Estos valores son compatibles con el broker simple de Spring; valores muy agresivos (< 1000 ms) pueden saturar la conexión.

### 9.4 Buenas prácticas operativas
- **Suscribirse antes de publicar** en el destino `/app/...` para no perder el `@SendTo` del primer mensaje.
- **No** enviar `id`, `conversationId`, `timestamp`, `type=CHAT` ni `genesysMessageId` al publicar (los gestiona el servidor).
- Tratar el `LEAVE` propio recibido como confirmación de desconexión limpia.
- Si la conversación se cierra (vía REST), el topic puede seguir activo pero ya no recibirá más mensajes funcionales; el cliente debe desuscribirse.

---

## 10. Referencias en el código

| Componente | Archivo |
|------------|---------|
| Config WS / STOMP | `src/main/java/com/pichincha/websocketchatproject/configuration/WebSocketConfig.java` |
| Listener de sesión | `src/main/java/com/pichincha/websocketchatproject/configuration/WebSocketEventListener.java` |
| Controlador de chat | `src/main/java/com/pichincha/websocketchatproject/controller/ChatController.java` |
| Controlador de conversaciones (REST) | `src/main/java/com/pichincha/websocketchatproject/controller/ConversationController.java` |
| DTO de mensaje | `src/main/java/com/pichincha/websocketchatproject/dto/ChatMessageDto.java` |
| Enum de tipo de mensaje | `src/main/java/com/pichincha/websocketchatproject/domain/enums/MessageType.java` |
| Notificador WS de conversación | `src/main/java/com/pichincha/websocketchatproject/service/impl/ConversationNotifierImpl.java` |

---

## 11. Changelog del contrato

| Versión | Fecha | Cambios |
|---------|-------|---------|
| 1.0 | 2026-05-21 | Versión inicial del contrato extraída del código fuente vigente. |

