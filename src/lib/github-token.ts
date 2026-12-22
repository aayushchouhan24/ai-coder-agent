/**
 * GitHub Token Utilities
 * 
 * These utilities help manage GitHub personal access tokens for API access.
 * 
 * To create a GitHub token:
 * 1. Go to GitHub.com → Settings → Developer settings
 * 2. Click "Personal access tokens" → "Tokens (classic)"
 * 3. Generate new token with "repo" scope for public repositories
 * 4. Copy the token and use setGitHubToken() or save it manually
 */

/**
 * Set GitHub token in localStorage
 */
export function setGitHubToken(token: string): void {
  localStorage.setItem('github-token', token);
}

/**
 * Get GitHub token from localStorage
 */
export function getGitHubToken(): string | null {
  return localStorage.getItem('github-token');
}

/**
 * Remove GitHub token from localStorage
 */
export function removeGitHubToken(): void {
  localStorage.removeItem('github-token');
}

/**
 * Check if GitHub token is set
 */
export function hasGitHubToken(): boolean {
  return !!localStorage.getItem('github-token');
}

/**
 * Example usage in console:
 * 
 * // Set token
 * import { setGitHubToken } from '@/lib/github-token';
 * setGitHubToken('ghp_your_token_here');
 * 
 * // Check if token exists
 * import { hasGitHubToken } from '@/lib/github-token';
 * console.log('Has token:', hasGitHubToken());
 */
