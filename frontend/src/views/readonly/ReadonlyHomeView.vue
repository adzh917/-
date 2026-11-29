<template>
  <ReadonlyLoader :show="showLoader" />
  <div v-if="ready" class="container">
    <header class="readonly-home-header">
      <RouterLink class="logo-link" :to="{ name: 'readonly-intro' }" aria-label="介绍页">
        <img :src="logoSrc" :alt="logoAlt" class="logo-icon" width="100" height="100">
      </RouterLink>
      <div>
        <h1>{{ siteTitle }}</h1>
        <div class="subtitle">LIBRARY TERMINAL</div>
      </div>
    </header>

    <div class="intro-card intro-reveal" v-html="introHtml"></div>

    <div class="tabs-grid">
      <div v-if="nav.length === 0" class="empty-state">暂无项目</div>
      <RouterLink
        v-for="(tab, index) in nav"
        :key="tab.id"
        class="tab-card intro-reveal"
        :style="{ animationDelay: `${index * 0.05}s` }"
        :to="{ name: 'readonly-section', params: { tabId: tab.id } }"
      >
        {{ tab.name }}
      </RouterLink>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import ReadonlyLoader from '../../components/ReadonlyLoader.vue'
import { knowledgeApi } from '../../api/knowledge'
import { useReadonlyLoadGate } from '../../composables/useReadonlyLoadGate'

const loading = ref(true)
const { ready, showLoader } = useReadonlyLoadGate(loading)
const nav = ref([])
const introHtml = ref('')
const siteTitle = ref('知识库')
const useSpecialLogo = ref(false)
const logoSrc = computed(() => useSpecialLogo.value ? '/readonly/special-logo.svg' : '/readonly/logo.svg')
const logoAlt = computed(() => useSpecialLogo.value ? '特殊书本标志' : '书本标志')

onMounted(async () => {
  try {
    const [navData, introData, siteData, appearanceData] = await Promise.all([
      knowledgeApi.getNav(),
      knowledgeApi.getIntro(),
      knowledgeApi.getSiteTitle(),
      knowledgeApi.getSiteAppearance()
    ])
    nav.value = navData
    introHtml.value = introData.content || '<p>欢迎访问终端。</p>'
    siteTitle.value = siteData.title || '知识库'
    useSpecialLogo.value = appearanceData.useSpecialLogo === true
  } finally {
    loading.value = false
  }
})
</script>

<style scoped>
.readonly-home-header {
  position: relative;
  text-align: center;
  padding: 3rem 0 2rem;
  border-bottom: 1px solid var(--border);
  margin-bottom: 3rem;
}

.logo-link {
  position: absolute;
  left: 0;
  top: 50%;
  transform: translateY(-50%);
}

.readonly-home-header h1 {
  margin: 0;
}
</style>
