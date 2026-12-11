<template>
  <section id="footer-newsletter" :aria-label="copy.title" class="flex flex-col rounded-2xl bg-off-white p-5">
    <h3 class="text-xs font-semibold tracking-wide text-black/55">{{ copy.title }}</h3>
    <p class="mt-4 text-sm leading-relaxed text-black/70">{{ copy.description }}</p>
    <form class="mt-4" novalidate @submit.prevent="handleSubmit">
      <label for="newsletter-email" class="sr-only">{{ copy.placeholder }}</label>
      <div class="flex gap-2">
        <input
          id="newsletter-email"
          v-model="email"
          type="email"
          name="EMAIL"
          autocomplete="email"
          :placeholder="copy.placeholder"
          :aria-invalid="errorMessage !== ''"
          :aria-describedby="errorMessage ? 'newsletter-error' : 'newsletter-status'"
          :disabled="isSubmitting"
          class="min-w-0 flex-1 rounded-lg border border-black/15 bg-white px-3 py-2.5 text-sm text-black placeholder:text-black/45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-60 motion-reduce:transition-none"
          @input="handleInput"
        />
        <button
          type="submit"
          :disabled="isSubmitting"
          class="shrink-0 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-60 motion-reduce:transition-none"
        >
          {{ isSubmitting ? copy.submittingLabel : copy.submitLabel }}
        </button>
      </div>
      <p v-if="errorMessage" id="newsletter-error" role="alert" class="mt-2 text-sm text-red-600">
        {{ errorMessage }}
      </p>
      <p
        v-else-if="statusMessage"
        id="newsletter-status"
        role="status"
        aria-live="polite"
        class="mt-2 text-sm text-black/70"
      >
        {{ statusMessage }}
      </p>
      <p v-else id="newsletter-status" class="sr-only" aria-live="polite"></p>
    </form>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import newsletterCopy from '@/assets/data/newsletter.json'
import { isValidEmail, subscribeToNewsletter } from '@/services/newsletter'
import type { NewsletterCopy } from '@/types/newsletter'

type FormStatus = 'idle' | 'submitting' | 'success' | 'not-configured' | 'error'

const copy = newsletterCopy as NewsletterCopy
const email = ref('')
const status = ref<FormStatus>('idle')
const errorMessage = ref('')

const isSubmitting = computed(() => status.value === 'submitting')

const statusMessage = computed(() => {
  if (status.value === 'success') return copy.successMessage
  if (status.value === 'not-configured') return copy.notConfiguredMessage
  if (status.value === 'error') return copy.errorMessage
  return ''
})

const handleInput = () => {
  if (status.value !== 'idle') status.value = 'idle'
  errorMessage.value = ''
}

const handleSubmit = async () => {
  if (isSubmitting.value) return
  const value = email.value.trim()
  if (!value) {
    errorMessage.value = copy.emptyError
    return
  }
  if (!isValidEmail(value)) {
    errorMessage.value = copy.invalidError
    return
  }
  errorMessage.value = ''
  status.value = 'submitting'
  const result = await subscribeToNewsletter(value)
  status.value = result.status
  if (result.status === 'success') email.value = ''
}
</script>
