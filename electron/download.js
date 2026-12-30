import { createHash } from 'crypto';
import { createWriteStream } from 'fs';
import { mkdir, rename, rm } from 'fs/promises';
import { dirname } from 'path';
import { Readable, Transform } from 'stream';
import { pipeline } from 'stream/promises';

const fetchWithRetry = async (url, options = {}, retries = 3, delay = 1000) => {
  try {
    const response = await fetch(url, options);
    if (!response.ok) {
      throw new Error(`HTTP error. Status: ${response.status}`);
    }
    return response;
  } catch (error) {
    if (retries > 0) {
      console.debug(`Retrying... (${retries} retries left)`);
      await new Promise((resolve) => setTimeout(resolve, delay));
      return fetchWithRetry(url, options, retries - 1, delay);
    } else {
      throw new Error(`Failed to fetch ${url}: ${error.message}`);
    }
  }
};

/**
 * Download to a temporary file and move it into place only once it is complete and, if `sha256`
 * is given, verified. `dest` is therefore never left partially written.
 */
export const downloadFile = async (url, dest, { sha256, onProgress } = {}) => {
  await mkdir(dirname(dest), { recursive: true });

  const partial = `${dest}.partial`;
  const hash = createHash('sha256');

  try {
    const response = await fetchWithRetry(url);
    const total = Number(response.headers.get('content-length')) || null;
    let received = 0;

    await pipeline(
      Readable.fromWeb(response.body),
      new Transform({
        transform(chunk, _encoding, callback) {
          hash.update(chunk);
          received += chunk.length;
          onProgress?.(received, total);
          callback(null, chunk);
        },
      }),
      createWriteStream(partial),
    );

    if (sha256 && hash.digest('hex') !== sha256) {
      throw new Error(`Checksum of ${url} does not match.`);
    }
    await rename(partial, dest);
  } catch (error) {
    await rm(partial, { force: true });
    throw error;
  }
};
