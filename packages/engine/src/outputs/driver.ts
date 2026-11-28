export interface Driver {
  readonly label: string;
  start(): Promise<void>;
  /** Called every output tick with the current 512 channels. `changed` is false when the frame is the same as last tick. */
  send(frame: Uint8Array, changed: boolean): void;
  close(): Promise<void>;
  status(): { ok: boolean; message: string; framesSent: number };
}
