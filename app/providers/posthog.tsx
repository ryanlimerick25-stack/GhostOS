'use client'
import { projectKey } from './project'
import posthog from 'posthog-js'
import { PostHogProvider as PHProvider } from 'posthog-js/react'
import { useEffect } from 'react'

export function PostHogProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const production = ['ghostos.live', 'www.ghostos.live'].includes(window.location.hostname)
    const key = production ? projectKey : process.env.NEXT_PUBLIC_POSTHOG_TEST_PROJECT_KEY
    if (!key || (!production && key === projectKey)) return
    posthog.init(key, {
      api_host: 'https://us.i.posthog.com',
      person_profiles: 'identified_only',
      capture_pageview: true,
    })
  }, [])
  return <PHProvider client={posthog}>{children}</PHProvider>
}
