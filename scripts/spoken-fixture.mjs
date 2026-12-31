import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

/** Deterministic text, synthesized locally. Never opens a microphone or uses
 * a person's recordings. Non-macOS runners can supply the same 16 kHz WAV. */
export async function spokenFixture(directory) {
  const provided = process.env.TABITOMO_AIRPORT_SAMPLE;
  if (provided) return readFile(provided);
  const source = path.join(directory, 'ticket.aiff');
  const target = path.join(directory, 'ticket.wav');
  execFileSync('say', ['-v', 'Samantha', '-o', source, 'I need a ticket to the airport please.']);
  execFileSync('afconvert', [source, target, '-f', 'WAVE', '-d', 'LEI16@16000', '-c', '1']);
  return readFile(target);
}
