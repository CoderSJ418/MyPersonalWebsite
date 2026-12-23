<script setup lang="ts">
import type { BlogPost } from '@/types/blog'
import ContentCard from '@/components/common/ContentCard.vue'

interface Props {
  posts: BlogPost[]
  title?: string
}

withDefaults(defineProps<Props>(), {
  title: '接着看'
})

const emit = defineEmits<{
  click: [post: BlogPost]
}>()
</script>

<template>
  <section class="related-posts">
    <h3 class="related-posts__title">{{ title }}</h3>
    <div class="related-posts__grid">
      <ContentCard
v-for="post in posts" :key="post.id" variant="blog" :title="post.title" :description="post.excerpt"
        :category="post.category" :date="post.publishedAt" :read-time="post.readTime" :tags="post.tags"
        :cover-image="post.coverImage" :href="`/blog/${post.id}`" @click="emit('click', post)" />
    </div>
  </section>
</template>

<style scoped>
.related-posts {
  margin-top: 5em;
}

.related-posts__title {
  margin: 0 0 1.2em;
  font-size: clamp(1.5rem, 2.2vw, 2.25rem);
  font-weight: 500;
  line-height: 1.2;
  color: var(--color-black);
}

.related-posts__grid {
  display: grid;
  gap: var(--us-space-6);
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
}

/* ===== 响应式 ===== */
@media (max-width: 768px) {
  .related-posts {
    margin-top: 3em;
  }

  .related-posts__grid {
    grid-template-columns: 1fr;
  }
}
</style>
