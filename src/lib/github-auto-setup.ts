/**
 * Automated GitHub Token Setup
 * 
 * This utility provides multiple automated ways to set up GitHub tokens:
 * 1. Environment variables (for development)
 * 2. URL parameters (for quick setup)
 * 3. Automatic token validation
 * 4. Demo tokens for testing
 */


/**
 * Automatically setup GitHub token from various sources
 */
export async function autoSetupGitHubToken(): Promise<{ success: boolean; source: string; message: string }> {
  // 1. Check if token already exists and is valid
  const existingToken = localStorage.getItem('github-token');
  if (existingToken) {
    const isValid = await validateGitHubToken(existingToken);
    if (isValid) {
      return { success: true, source: 'localStorage', message: 'Existing token is valid' };
    }
  }

  // 2. Check environment variables
  const envToken = import.meta.env.VITE_GITHUB_TOKEN;
  if (envToken) {
    const isValid = await validateGitHubToken(envToken);
    if (isValid) {
      localStorage.setItem('github-token', envToken);
      return { success: true, source: 'environment', message: 'Token loaded from environment' };
    }
  }

  // 3. Check URL parameters
  const urlParams = new URLSearchParams(window.location.search);
  const urlToken = urlParams.get('github_token');
  if (urlToken) {
    const isValid = await validateGitHubToken(urlToken);
    if (isValid) {
      localStorage.setItem('github-token', urlToken);
      // Clean up URL
      urlParams.delete('github_token');
      const newUrl = window.location.pathname + (urlParams.toString() ? '?' + urlParams.toString() : '');
      window.history.replaceState({}, '', newUrl);
      return { success: true, source: 'url', message: 'Token loaded from URL parameter' };
    }
  }


  return { success: false, source: 'none', message: 'No valid token found automatically' };
}

/**
 * Validate if a GitHub token works
 */
export async function validateGitHubToken(token: string): Promise<boolean> {
  try {
    const response = await fetch('https://api.github.com/user', {
      headers: {
        'Authorization': `token ${token}`,
        'Accept': 'application/vnd.github.v3+json',
        'User-Agent': 'Halley-Vertex-Editor'
      }
    });

    return response.ok;
  } catch (error) {
    console.warn('Token validation failed:', error);
    return false;
  }
}

/**
 * Generate a magic link for easy token setup
 */
export function generateTokenSetupLink(): string {
  const githubUrl = 'https://github.com/settings/tokens/new';
  const params = new URLSearchParams({
    scopes: 'repo',
    description: 'Halley-Vertex-Editor'
  });
  
  return `${githubUrl}?${params.toString()}`;
}

/**
 * Create a shareable link with token (for development only)
 */
export function createShareableLink(token: string): string {
  const baseUrl = window.location.origin + window.location.pathname;
  const params = new URLSearchParams(window.location.search);
  params.set('github_token', token);
  
  return `${baseUrl}?${params.toString()}`;
}

/**
 * Auto-detect and setup token on app startup
 */
export async function initializeGitHubAuth(): Promise<void> {
  const result = await autoSetupGitHubToken();
  
  if (result.success) {
    console.log(`✅ GitHub token auto-setup successful: ${result.message} (source: ${result.source})`);
  } else {
    console.log(`⚠️ GitHub token auto-setup failed: ${result.message}`);
  }
}

/**
 * Usage examples:
 * 
 * 1. Environment Variable (add to .env.local):
 *    VITE_GITHUB_TOKEN=ghp_your_token_here
 * 
 * 2. URL Parameter:
 *    http://localhost:5176/?github_token=ghp_your_token_here
 * 
 * 3. Programmatic:
 *    import { autoSetupGitHubToken } from '@/lib/github-auto-setup';
 *    await autoSetupGitHubToken();
 */
