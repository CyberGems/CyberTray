import { useState } from 'react'
import { translate, type TranslationKey } from './locales'

export type StarState = 'idle' | 'busy' | 'starred' | 'opened' | 'error'

/** Label for one step of the star request, in the active language. */
export function githubStarLabel(state: StarState): string {
  return translate(`github_star_${state}` as TranslationKey)
}

export function useGitHubStar(request: () => Promise<string>) {
  const [state, setState] = useState<StarState>('idle')
  const giveStar = async () => {
    if (state === 'busy') return
    setState('busy')
    try { setState(await request() === 'starred' ? 'starred' : 'opened') }
    catch (error) { console.error(error); setState('error') }
  }
  return { giveStar, starState: state, starLabel: githubStarLabel(state) }
}
