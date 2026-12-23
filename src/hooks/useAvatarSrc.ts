import { useEffect, useState } from 'react';
import { resolveFileUrl } from '@/services/blocks-data';

/** Resolve the profile's stored avatar value into a display URL — the value
 *  can be EITHER a storage fileId (resolved into a fresh download URL) or a
 *  data URI from an earlier inline store (used as-is). Null while resolving
 *  or when the file is unreadable (the caller then shows the initials). */
export function useAvatarSrc(fileId: string | null | undefined): string | null {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    if (!fileId) {
      setSrc(null);
      return;
    }
    if (fileId.startsWith('data:')) {
      setSrc(fileId);
      return;
    }
    resolveFileUrl(fileId).then((url) => {
      if (!cancelled) setSrc(url);
    });
    return () => { cancelled = true; };
  }, [fileId]);
  return src;
}
