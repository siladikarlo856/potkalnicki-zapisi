<script setup lang="ts">
import { DIALECT_LANG, STANDARD_LANG } from '~~/shared/utils/speechLang'

// A word's example sentence in both registers: the dialect as people say it, and the same sentence in standard
// Croatian. Each line carries its own visible label, so the two are told apart by words, type (the dialect is
// italic in quotation marks, the standard upright) and `lang`, never by colour alone. The labels stay with their
// text: a word with only one of the two shows one labelled line and no empty slot. Never correct the dialect.
const props = withDefaults(defineProps<{
  /** The sentence as spoken (Example.text), shown in „ ” quotation marks. */
  dialect?: string
  /** The same sentence in standard Croatian (Example.translation). */
  standard?: string
  /** The settlement the sentence was recorded in, when known. */
  place?: string
  /** `md` for a page, `sm` for cards, feedback panels and other tight spaces. */
  size?: 'md' | 'sm'
  /** On the accent-coloured surface: text inherits the on-accent colour instead of muted greys. */
  onAccent?: boolean
}>(), { size: 'md' })

const { t } = useI18n()
const dialectText = computed(() => props.dialect?.trim() || '')
const standardText = computed(() => props.standard?.trim() || '')
</script>

<template>
  <div
    v-if="dialectText || standardText"
    class="flex min-w-0 flex-col gap-1.5"
    :data-size="size"
    data-testid="pz-example"
  >
    <dl
      class="m-0 flex flex-col"
      :class="size === 'sm' ? 'gap-1.5' : 'gap-3'"
    >
      <div
        v-if="dialectText"
        class="flex min-w-0 flex-col gap-0.5 border-s-[3px] ps-3"
        :class="onAccent ? 'border-current' : 'border-(--pz-accent)'"
        data-testid="example-dialect-row"
      >
        <dt
          class="pz-overline"
          :class="onAccent ? '' : 'text-muted'"
          data-testid="example-dialect-label"
        >
          {{ t('pz.example.dialect') }}
        </dt>
        <dd
          class="m-0 font-serif font-semibold italic wrap-anywhere"
          :class="[size === 'sm' ? 'text-base/6' : 'text-xl/[1.5] lg:text-[22px]/[1.5]', onAccent ? '' : 'text-highlighted']"
          :lang="DIALECT_LANG"
          data-testid="example-dialect"
        >
          „{{ dialectText }}”
        </dd>
      </div>
      <div
        v-if="standardText"
        class="flex min-w-0 flex-col gap-0.5 border-s-[3px] border-transparent ps-3"
        data-testid="example-standard-row"
      >
        <dt
          class="pz-overline"
          :class="onAccent ? '' : 'text-muted'"
          data-testid="example-standard-label"
        >
          {{ t('pz.example.standard') }}
        </dt>
        <dd
          class="m-0 wrap-anywhere"
          :class="[size === 'sm' ? 'text-sm/5' : 'pz-body', onAccent ? '' : 'text-default']"
          :lang="STANDARD_LANG"
          data-testid="example-standard"
        >
          {{ standardText }}
        </dd>
      </div>
    </dl>
    <p
      v-if="place"
      class="pz-caption ps-[calc(3px+0.75rem)] font-normal"
      :class="onAccent ? '' : 'text-muted'"
      data-testid="example-place"
    >
      {{ place }}
    </p>
  </div>
</template>
