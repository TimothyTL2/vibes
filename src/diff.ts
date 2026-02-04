// Word-level diff utility

/** Strip trailing punctuation for comparison (so "is" matches "is.") */
function normalize(word: string): string {
  return word.replace(/[.,!?;:]+$/, '');
}

export type DiffSegment =
  | { type: 'unchanged'; text: string }
  | { type: 'added'; text: string; replaced: string }
  | { type: 'deleted'; text: string };

/**
 * Compute word-level diff between old and new text.
 * Returns segments that are either unchanged or added (with what was replaced).
 */
export function wordDiff(oldText: string, newText: string): DiffSegment[] {
  const oldWords = oldText.split(/\s+/).filter(Boolean);
  const newWords = newText.split(/\s+/).filter(Boolean);

  // Find longest common subsequence using dynamic programming
  const lcs = findLCS(oldWords, newWords);

  const result: DiffSegment[] = [];
  let oldIdx = 0;
  let newIdx = 0;
  let lcsIdx = 0;

  while (newIdx < newWords.length) {
    if (lcsIdx < lcs.length && normalize(newWords[newIdx]) === normalize(lcs[lcsIdx])) {
      // This word is in the LCS - it's unchanged
      // But first, handle any words we skipped (these were deleted)
      const skippedOld: string[] = [];
      while (oldIdx < oldWords.length && normalize(oldWords[oldIdx]) !== normalize(lcs[lcsIdx])) {
        skippedOld.push(oldWords[oldIdx]);
        oldIdx++;
      }

      // Emit deleted segment for skipped old words
      if (skippedOld.length > 0) {
        result.push({
          type: 'deleted',
          text: skippedOld.join(' '),
        });
      }

      // Collect consecutive unchanged words
      let unchangedStart = newIdx;
      while (
        lcsIdx < lcs.length &&
        newIdx < newWords.length &&
        normalize(newWords[newIdx]) === normalize(lcs[lcsIdx]) &&
        oldIdx < oldWords.length &&
        normalize(oldWords[oldIdx]) === normalize(lcs[lcsIdx])
      ) {
        lcsIdx++;
        newIdx++;
        oldIdx++;
      }

      if (unchangedStart < newIdx) {
        result.push({
          type: 'unchanged',
          text: newWords.slice(unchangedStart, newIdx).join(' '),
        });
      }
    } else {
      // This word is new/added
      // Find what old words were replaced (words between last match and next match)
      const addedStart = newIdx;
      const replacedStart = oldIdx;

      // Find next matching point
      while (
        newIdx < newWords.length &&
        (lcsIdx >= lcs.length || normalize(newWords[newIdx]) !== normalize(lcs[lcsIdx]))
      ) {
        newIdx++;
      }

      // Find old words that were replaced
      while (
        oldIdx < oldWords.length &&
        (lcsIdx >= lcs.length || normalize(oldWords[oldIdx]) !== normalize(lcs[lcsIdx]))
      ) {
        oldIdx++;
      }

      const addedText = newWords.slice(addedStart, newIdx).join(' ');
      const replacedText = oldWords.slice(replacedStart, oldIdx).join(' ');

      if (addedText) {
        result.push({
          type: 'added',
          text: addedText,
          replaced: replacedText,
        });
      } else if (replacedText) {
        result.push({
          type: 'deleted',
          text: replacedText,
        });
      }
    }
  }

  // Handle any remaining old words as deletions (trailing deletions)
  if (oldIdx < oldWords.length) {
    result.push({
      type: 'deleted',
      text: oldWords.slice(oldIdx).join(' '),
    });
  }

  return result;
}

/**
 * Find longest common subsequence of two word arrays.
 * Uses normalized comparison (ignoring trailing punctuation).
 */
function findLCS(a: string[], b: string[]): string[] {
  const m = a.length;
  const n = b.length;

  // DP table
  const dp: number[][] = Array(m + 1)
    .fill(null)
    .map(() => Array(n + 1).fill(0));

  // Fill DP table (using normalized comparison)
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (normalize(a[i - 1]) === normalize(b[j - 1])) {
        dp[i][j] = dp[i - 1][j - 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
      }
    }
  }

  // Backtrack to find LCS
  const lcs: string[] = [];
  let i = m;
  let j = n;
  while (i > 0 && j > 0) {
    if (normalize(a[i - 1]) === normalize(b[j - 1])) {
      lcs.unshift(a[i - 1]);
      i--;
      j--;
    } else if (dp[i - 1][j] > dp[i][j - 1]) {
      i--;
    } else {
      j--;
    }
  }

  return lcs;
}
