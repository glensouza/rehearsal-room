import { rename } from 'node:fs/promises';

// Windows scanners can briefly hold a completed file/directory open. Keep the
// atomic rename, retry a bounded number of times, and expose persistent errors.
export async function atomicRename(source: string, destination: string, operation: typeof rename = rename): Promise<void> {
  for(let attempt=0;;attempt++) {
    try { await operation(source,destination); return; }
    catch(error) {
      if(attempt>=5 || !['EPERM','EACCES','EBUSY'].includes((error as NodeJS.ErrnoException).code || '')) throw error;
      await new Promise(resolve=>setTimeout(resolve,25*2**attempt));
    }
  }
}
