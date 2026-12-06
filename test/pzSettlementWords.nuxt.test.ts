import { describe, expect, it, vi } from 'vitest'
import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import Settlement from '../app/pages/mjesta/[opcina]/[naselje].vue'
import { registerAtlasApiEndpoints } from './helpers/registerAtlasApi'
import type { AtlasSettlementResponse } from '../shared/types/publicAtlas'
import type { PublicWords } from '../shared/utils/word'

registerAtlasApiEndpoints()

const municipality = { id: 'm-kalnik', slug: 'opcina-kalnik', name: 'Kalnik', label: 'Općina Kalnik', kind: 'municipality', path: '/mjesta/opcina-kalnik/' } as const
const settlement = (slug: string, name: string): AtlasSettlementResponse => ({
  settlement: { id: `s-${slug}`, slug, name, code: null, path: `/mjesta/opcina-kalnik/${slug}/`, centroid: null, credits: [], updatedAt: '2026-11-02T10:00:00.000Z' },
  municipality,
  items: [],
  persons: [],
  intangible: []
})
registerEndpoint('/api/atlas/settlements/sopron', () => settlement('sopron', 'Šopron'))
registerEndpoint('/api/atlas/settlements/borje', () => settlement('borje', 'Borje'))

// One word said in Borje, and so in the municipality, none said in Šopron.
const words: PublicWords = {
  words: [{
    id: 'w-hiza', slug: 'hiza', headword: 'hiža', meaning: { hr: 'kuća' }, partOfSpeech: 'imenica', status: 'verified',
    variants: [{ id: 'v-hiza', form: 'hiža', status: 'verified', usages: [{ areaId: 's-borje', confidence: 'confirmed' }] }],
    sources: []
  }],
  areas: [
    { id: 'm-kalnik', name: 'Kalnik', kind: 'municipality', parentId: null },
    { id: 's-borje', name: 'Borje', kind: 'settlement', parentId: 'm-kalnik' },
    { id: 's-sopron', name: 'Šopron', kind: 'settlement', parentId: 'm-kalnik' }
  ] as PublicWords['areas']
}
registerEndpoint('/api/heritage/words', () => words)

describe('Settlement without records: words from the wider area', () => {
  it('lists the municipality\'s words under a heading that says they come from the wider area, not from the village', async () => {
    const page = await mountSuspended(Settlement, { route: { path: '/mjesta/opcina-kalnik/sopron/', params: { opcina: 'opcina-kalnik', naselje: 'sopron' } } })
    await vi.waitFor(() => expect(page.find('[data-testid="settlement-area-words"]').exists()).toBe(true))
    expect(page.get('[data-testid="settlement-area-words-title"]').text()).toBe('Riječi iz šire okolice')
    expect(page.get('[data-testid="settlement-area-words"]').text()).toContain('hiža')
    expect(page.find('[data-testid="settlement-words"]').exists()).toBe(false)
    page.unmount()
  })

  it('shows the village\'s own words as "Riječi odavde", never as wider-area words', async () => {
    const page = await mountSuspended(Settlement, { route: { path: '/mjesta/opcina-kalnik/borje/', params: { opcina: 'opcina-kalnik', naselje: 'borje' } } })
    await vi.waitFor(() => expect(page.find('[data-testid="settlement-words"]').exists()).toBe(true))
    expect(page.find('[data-testid="settlement-area-words"]').exists()).toBe(false)
    page.unmount()
  })
})
