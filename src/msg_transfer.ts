/**
 * Inline MsgTransfer proto encoding for IBC applications/transfer/v1.
 *
 * Why this exists:
 *   cosmjs-types ships CJS-only with a strict `exports` map.  Under NodeNext
 *   module resolution, TypeScript will refuse to `import` from it and Node
 *   will reject a bare `require()` from an ESM context.  Rather than reaching
 *   for createRequire + path hacks, we inline the minimal Protobuf encode/
 *   decode that cosmjs-stargate needs when you `registry.register()` the type.
 *
 * The encoding mirrors ibc-go's cosmos.proto-generated MsgTransfer:
 *   /ibc.applications.transfer.v1.MsgTransfer
 */

// ---------------------------------------------------------------------------
// Height
// ---------------------------------------------------------------------------

interface Height {
  revisionNumber?: bigint;
  revisionHeight?: bigint;
}

function encodeHeight(height: Height): Uint8Array {
  const bytes: number[] = [];
  if (height.revisionNumber !== undefined && height.revisionNumber !== 0n) {
    bytes.push(0x08); // field 1, varint
    appendVarint(bytes, height.revisionNumber);
  }
  if (height.revisionHeight !== undefined && height.revisionHeight !== 0n) {
    bytes.push(0x10); // field 2, varint
    appendVarint(bytes, height.revisionHeight);
  }
  return new Uint8Array(bytes);
}

// ---------------------------------------------------------------------------
// MsgTransfer
// ---------------------------------------------------------------------------

export interface MsgTransferFields {
  sourcePort: string;
  sourceChannel: string;
  token?: { denom: string; amount: string };
  sender: string;
  receiver: string;
  timeoutHeight?: Height;
  timeoutTimestamp?: bigint;
  memo?: string;
}

/**
 * Protobuf-encode a MsgTransfer message.
 * Compatible with the cosmjs registry.register / signAndBroadcast flow.
 */
function encodeMsgTransfer(msg: MsgTransferFields): Uint8Array {
  const bytes: number[] = [];

  appendString(bytes, 1, msg.sourcePort);
  appendString(bytes, 2, msg.sourceChannel);

  if (msg.token !== undefined) {
    const tokenBytes: number[] = [];
    appendString(tokenBytes, 1, msg.token.denom);
    appendString(tokenBytes, 2, msg.token.amount);
    appendLengthDelimited(bytes, 3, new Uint8Array(tokenBytes));
  }

  appendString(bytes, 4, msg.sender);
  appendString(bytes, 5, msg.receiver);

  if (msg.timeoutHeight !== undefined) {
    const hBytes = encodeHeight(msg.timeoutHeight);
    if (hBytes.length > 0) {
      appendLengthDelimited(bytes, 6, hBytes);
    }
  }

  if (msg.timeoutTimestamp !== undefined && msg.timeoutTimestamp !== 0n) {
    bytes.push(0x38); // field 7, varint (7 << 3 | 0)
    appendVarint(bytes, msg.timeoutTimestamp);
  }

  if (msg.memo !== undefined && msg.memo !== "") {
    appendString(bytes, 8, msg.memo);
  }

  return new Uint8Array(bytes);
}

function decodeMsgTransfer(data: Uint8Array): MsgTransferFields {
  // Minimal decode — only what cosmjs needs for re-encoding
  const result: MsgTransferFields = {
    sourcePort: "",
    sourceChannel: "",
    sender: "",
    receiver: "",
  };
  let offset = 0;
  while (offset < data.length) {
    const tag = data[offset]!;
    offset++;
    const fieldNumber = tag >> 3;
    const wireType = tag & 0x7;
    if (wireType === 0) {
      const [val, len] = readVarint(data, offset);
      offset += len;
      if (fieldNumber === 7) result.timeoutTimestamp = val;
    } else if (wireType === 2) {
      const [strLen, lenLen] = readVarint(data, offset);
      offset += lenLen;
      const strBytes = data.slice(offset, offset + Number(strLen));
      offset += Number(strLen);
      const str = new TextDecoder().decode(strBytes);
      if (fieldNumber === 1) result.sourcePort = str;
      else if (fieldNumber === 2) result.sourceChannel = str;
      else if (fieldNumber === 4) result.sender = str;
      else if (fieldNumber === 5) result.receiver = str;
      else if (fieldNumber === 8) result.memo = str;
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// Registry-compatible codec object (cosmjs uses .encode / .decode)
// ---------------------------------------------------------------------------

export const MsgTransfer = {
  typeUrl: "/ibc.applications.transfer.v1.MsgTransfer",
  encode(msg: MsgTransferFields): { finish(): Uint8Array } {
    const encoded = encodeMsgTransfer(msg);
    return { finish: () => encoded };
  },
  decode(data: Uint8Array): MsgTransferFields {
    return decodeMsgTransfer(data);
  },
  fromPartial(msg: Partial<MsgTransferFields>): MsgTransferFields {
    const result: MsgTransferFields = {
      sourcePort: msg.sourcePort ?? "",
      sourceChannel: msg.sourceChannel ?? "",
      sender: msg.sender ?? "",
      receiver: msg.receiver ?? "",
    };
    if (msg.token !== undefined) result.token = msg.token;
    if (msg.timeoutHeight !== undefined) result.timeoutHeight = msg.timeoutHeight;
    if (msg.timeoutTimestamp !== undefined) result.timeoutTimestamp = msg.timeoutTimestamp;
    if (msg.memo !== undefined) result.memo = msg.memo;
    return result;
  },
};

// ---------------------------------------------------------------------------
// Proto encoding helpers
// ---------------------------------------------------------------------------

function appendVarint(bytes: number[], value: bigint): void {
  let v = value;
  while (v > 127n) {
    bytes.push(Number(v & 0x7fn) | 0x80);
    v >>= 7n;
  }
  bytes.push(Number(v));
}

function appendString(bytes: number[], fieldNumber: number, value: string): void {
  if (value === "") return;
  const encoded = new TextEncoder().encode(value);
  bytes.push((fieldNumber << 3) | 2);
  appendVarint(bytes, BigInt(encoded.length));
  for (const b of encoded) bytes.push(b);
}

function appendLengthDelimited(
  bytes: number[],
  fieldNumber: number,
  value: Uint8Array,
): void {
  bytes.push((fieldNumber << 3) | 2);
  appendVarint(bytes, BigInt(value.length));
  for (const b of value) bytes.push(b);
}

function readVarint(data: Uint8Array, offset: number): [bigint, number] {
  let result = 0n;
  let shift = 0n;
  let len = 0;
  while (offset + len < data.length) {
    const byte = data[offset + len]!;
    len++;
    result |= BigInt(byte & 0x7f) << shift;
    shift += 7n;
    if ((byte & 0x80) === 0) break;
  }
  return [result, len];
}
