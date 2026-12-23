<template>
  <SEOHead
    title="交互实验室"
    description="我做的交互实验：24 个动效场景和 14 个底层组件，每个都能调参数，源码可以直接复制走。"
    type="website"
    :structured-data="structuredData"
  />
  <!-- Lab 纯黑底（对位 Playground） -->
  <div class="min-h-screen bg-black text-white" data-bg-class="is-black-bg">
    <LabCatalog />
  </div>
</template>

<script setup lang="ts">
import { onMounted } from 'vue'

import LabCatalog from '@/components/lab/LabCatalog.vue'
import SEOHead from '@/components/common/SEOHead.vue'
import { labRegistry } from '@/config/labRegistry'
import { labCollectionStructuredData } from '@/utils/structuredData'

const structuredData = labCollectionStructuredData(labRegistry)

onMounted(() => window.scrollTo({ top: 0 }))
</script>
