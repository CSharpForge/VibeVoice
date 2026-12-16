import { AccessToken } from "livekit-server-sdk";
import crypto from "node:crypto";

import { HOST_ATTRIBUTE } from "./room-state";

export type TokenInput = {
  apiKey: string;
  apiSecret: string;
  identity: string;
  name: string;
  roomName: string;
  ttlSeconds: number;
  // Marks the room's host for everyone (participant attribute host = "1").
  // Set only by the server; clients cannot change their own attributes.
  isHost?: boolean;
};

export async function createLiveKitToken(input: TokenInput): Promise<string> {
  const token = new AccessToken(input.apiKey, input.apiSecret, {
    identity: input.identity,
    name: input.name,
    ttl: input.ttlSeconds,
    attributes: input.isHost ? { [HOST_ATTRIBUTE]: "1" } : undefined,
  });

  token.addGrant({
    room: input.roomName,
    roomJoin: true,
    canPublish: true,
    canPublishData: true,
    canSubscribe: true,
    // No canUpdateOwnMetadata: the client never changes its own name or
    // metadata, and the grant would let anyone rename themselves past the
    // 42-character limit or pose as someone else after joining.
  });

  return token.toJwt();
}

export function createParticipantIdentity(roomName: string): string {
  return `${roomName}_${cryptoRandomId()}`;
}

function cryptoRandomId(): string {
  return crypto.randomUUID();
}
