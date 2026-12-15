import { createHash } from 'node:crypto';
import { lstat, readFile } from 'node:fs/promises';
import path from 'node:path';
import { SOURCE_CANVAS_BRIDGE_REVISION, SOURCE_CANVAS_PROTOCOL } from './source-canvas-contract';

/** Update the runtime of an installed adapter while preserving its config and markers. */
export async function syncPreviewBridge(directory: string, hashesKey: 'hashes' | 'generatedHashes', generateBridge: () => string) {
  const bridgeName = 'bridge-client.mjs';
  const statePath = path.join(directory, 'state.json');
  const stateInfo = await lstat(statePath);
  if (!stateInfo.isFile() || stateInfo.isSymbolicLink()) throw new Error('The preview adapter state was replaced.');
  const previousState = await readFile(statePath, 'utf8');
  const state = JSON.parse(previousState) as {
    protocol?: number; bridgeRevision?: number;
    hashes?: Record<string, string>; generatedHashes?: Record<string, string>;
  };
  if (state.protocol !== SOURCE_CANVAS_PROTOCOL || (state.bridgeRevision ?? 0) >= SOURCE_CANVAS_BRIDGE_REVISION) return { updated: false };

  const bridgePath = path.join(directory, bridgeName);
  const bridgeInfo = await lstat(bridgePath);
  if (!bridgeInfo.isFile() || bridgeInfo.isSymbolicLink()) throw new Error('The preview bridge file was replaced.');
  const previousBridge = await readFile(bridgePath, 'utf8');
  const hashes = state[hashesKey];
  const nextBridge = generateBridge();
  if (previousBridge !== nextBridge && createHash('sha256').update(previousBridge).digest('hex') !== hashes?.[bridgeName]) {
    throw new Error('The preview bridge has local changes.');
  }
  const { atomicWrite } = await import('./edit-history');
  if (previousBridge !== nextBridge) atomicWrite(bridgePath, nextBridge, previousBridge);
  const nextState = {
    ...state,
    bridgeRevision: SOURCE_CANVAS_BRIDGE_REVISION,
    [hashesKey]: { ...hashes, [bridgeName]: createHash('sha256').update(nextBridge).digest('hex') },
  };
  atomicWrite(statePath, JSON.stringify(nextState, null, 2), previousState);
  return { updated: true };
}
