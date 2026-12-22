import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

interface GitHubSettingsProps {
    onTokenSaved?: () => void;
    autoOpen?: boolean;
}

export function GitHubSettings({ onTokenSaved }: GitHubSettingsProps) {
    const [token, setToken] = useState('');
    const [isTokenSet, setIsTokenSet] = useState(false);
    const [isAutoGenerating, setIsAutoGenerating] = useState(false);

    useEffect(() => {
        const savedToken = localStorage.getItem('github-token');
        setIsTokenSet(!!savedToken);
        if (savedToken) {
            setToken(savedToken.substring(0, 8) + '...');
        }
    }, []);

    // Auto-open GitHub token creation page
    const handleAutoSetup = () => {
        setIsAutoGenerating(true);
        const tokenUrl = 'https://github.com/settings/tokens/new?scopes=repo&description=Halley-Vertex-Editor';
        window.open(tokenUrl, '_blank');

        // Show instructions
        setTimeout(() => {
            setIsAutoGenerating(false);
        }, 2000);
    };

    const handleSaveToken = () => {
        if (token && token !== '...' && !token.endsWith('...')) {
            localStorage.setItem('github-token', token);
            setIsTokenSet(true);
            setToken(token.substring(0, 8) + '...');
            onTokenSaved?.();
        }
    };

    const handleRemoveToken = () => {
        localStorage.removeItem('github-token');
        setIsTokenSet(false);
        setToken('');
    };

    const handleEditToken = () => {
        setToken('');
        setIsTokenSet(false);
    };

    return (
        <Card className="p-4 border-zinc-800 bg-zinc-900">
            <div className="space-y-4">
                <div>
                    <h3 className="text-sm font-medium text-zinc-300 mb-2">GitHub Access Token</h3>
                    <p className="text-xs text-zinc-500 mb-3">
                        Add a GitHub personal access token to avoid rate limits and access private repositories.
                    </p>
                </div>

                {!isTokenSet ? (
                    <div className="space-y-3">
                        <div className="flex gap-2">
                            <Button
                                onClick={handleAutoSetup}
                                className="flex-1"
                                disabled={isAutoGenerating}
                            >
                                {isAutoGenerating ? 'Opening GitHub...' : '🚀 Auto Setup Token'}
                            </Button>
                        </div>

                        <div className="relative">
                            <div className="absolute inset-0 flex items-center">
                                <span className="w-full border-t border-zinc-700" />
                            </div>
                            <div className="relative flex justify-center text-xs uppercase">
                                <span className="bg-zinc-900 px-2 text-zinc-500">Or enter manually</span>
                            </div>
                        </div>

                        <input
                            type="password"
                            value={token}
                            onChange={(e) => setToken(e.target.value)}
                            placeholder="ghp_xxxxxxxxxxxxxxxxxxxx"
                            className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded text-sm text-white placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                        />
                        <Button
                            onClick={handleSaveToken}
                            disabled={!token}
                            size="sm"
                            className="w-full"
                            variant="outline"
                        >
                            Save Token Manually
                        </Button>
                        <div className="text-xs text-zinc-500">
                            <p><strong>Auto Setup:</strong> Creates a token with the right permissions automatically!</p>
                            <p className="mt-1"><strong>Manual Setup:</strong></p>
                            <ol className="list-decimal list-inside mt-1 space-y-1">
                                <li>Go to GitHub Settings → Developer settings</li>
                                <li>Click "Personal access tokens" → "Tokens (classic)"</li>
                                <li>Generate new token with "repo" scope</li>
                                <li>Copy and paste the token above</li>
                            </ol>
                        </div>
                    </div>
                ) : (
                    <div className="space-y-3">
                        <div className="flex items-center justify-between">
                            <span className="text-sm text-zinc-400 font-mono">{token}</span>
                            <div className="space-x-2">
                                <Button onClick={handleEditToken} variant="outline" size="sm">
                                    Edit
                                </Button>
                                <Button onClick={handleRemoveToken} variant="outline" size="sm">
                                    Remove
                                </Button>
                            </div>
                        </div>
                        <p className="text-xs text-green-500">✓ GitHub token is set and ready to use</p>
                    </div>
                )}
            </div>
        </Card>
    );
}
