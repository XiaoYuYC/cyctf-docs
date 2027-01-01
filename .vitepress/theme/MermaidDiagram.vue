<script setup lang="ts">
import { onMounted, ref, useId, watch } from 'vue'
import { useData } from 'vitepress'

const props = defineProps<{ source: string }>()
const { isDark } = useData()
const id = 'diagram-' + useId()
const svg = ref('')
const failed = ref(false)

onMounted(() => {
  watch([() => props.source, isDark], async ([encoded, dark], _, onCleanup) => {
    let current = true
    onCleanup(() => { current = false })
    failed.value = false
    try {
      const { default: mermaid } = await import('mermaid')
      if (!current) return
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        theme: dark ? 'dark' : 'neutral',
        fontFamily: 'system-ui, sans-serif',
        flowchart: { htmlLabels: false, useMaxWidth: true, curve: 'basis' }
      })
      const result = await mermaid.render(id, decodeURIComponent(encoded))
      if (current) svg.value = result.svg
    } catch {
      if (current) failed.value = true
    }
  }, { immediate: true })
})
</script>

<template>
  <figure class="architecture" aria-label="核心机与独立靶机的连接关系">
    <details v-if="failed">
      <summary>暂时无法绘图，查看 Mermaid 源码</summary>
      <pre>{{ decodeURIComponent(source) }}</pre>
    </details>
    <div v-else-if="svg" v-html="svg" />
    <p v-else role="status">正在绘制架构图…</p>
  </figure>
</template>
