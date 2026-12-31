<template>
  <div class="account-page">
    <div class="container mx-auto px-4 py-8">
      <router-link v-if="managementRoute.query.returnTo === 'expedition'" class="text-blue-700" to="/expedition">
        ← 返回远征
      </router-link>
      <div class="mb-8">
        <h1 class="text-3xl font-bold text-gray-800 mb-2">{{ managementWindow ? '账号登录' : '档案与账号' }}</h1>
      </div>

      <div class="grid grid-cols-1 gap-8" :class="managementWindow ? 'mx-auto max-w-xl' : 'lg:grid-cols-2'">
        <!-- 本地档案 -->
        <div v-if="!managementWindow" class="min-w-0 space-y-6">
          <el-card>
            <template #header>
              <div class="flex items-center">
                <el-icon class="mr-2"><User /></el-icon>
                <span>本地档案</span>
                <router-link to="/profile" class="ml-auto">备份与恢复</router-link>
              </div>
            </template>

            <div class="space-y-4">
              <div>
                <label class="block text-sm font-medium text-gray-700 mb-1">档案 UID</label>
                <div class="flex items-center space-x-2">
                  <code class="bg-gray-100 px-3 py-2 rounded text-sm font-mono flex-1 min-w-0 break-all">
                    {{ playerStore.id }}
                  </code>
                  <SeerButton size="small" aria-label="复制档案 UID" @click="copyPlayerId">
                    <el-icon><DocumentCopy /></el-icon>
                  </SeerButton>
                </div>
                <p class="text-xs text-gray-500 mt-1">UID 是公开的档案编号，不能用于登录或接管对战席位。</p>
              </div>

              <div>
                <label class="block text-sm font-medium text-gray-700 mb-1">玩家名称</label>
                <div class="flex items-center space-x-2">
                  <el-input class="seer-textbox"
                    v-if="editingName"
                    ref="nameInput"
                    v-model="newName"
                    size="small"
                    maxlength="30"
                    show-word-limit
                    @keyup.enter="saveName"
                    @keyup.esc="cancelEdit"
                    @blur="saveName"
                  />
                  <span v-else class="flex-1 py-2">{{ playerStore.name }}</span>

                  <SeerButton size="small" @click="editingName ? saveName() : startEditName()">
                    <el-icon>
                      <Check v-if="editingName" />
                      <Edit v-else />
                    </el-icon>
                  </SeerButton>
                </div>
              </div>

              <el-alert title="清除本地数据前请先备份" type="info" :closable="false" show-icon>
                <p>仅凭 UID 无法恢复本地档案、队伍和设置。</p>
              </el-alert>
            </div>
          </el-card>

          <!-- 快速操作 -->
          <el-card>
            <template #header>
              <div class="flex items-center">
                <el-icon class="mr-2"><Setting /></el-icon>
                <span>快速操作</span>
              </div>
            </template>

            <div class="space-y-3">
              <router-link to="/storage">
                <SeerButton type="primary" class="w-full">
                  <el-icon class="mr-2"><FolderOpened /></el-icon>
                  管理精灵和队伍
                </SeerButton>
              </router-link>

              <router-link to="/team-builder">
                <SeerButton type="success" class="w-full">
                  <el-icon class="mr-2"><Plus /></el-icon>
                  创建新队伍
                </SeerButton>
              </router-link>
            </div>
          </el-card>
        </div>

        <div
          v-if="!isStaticMode"
          class="min-w-0 space-y-6"
          :class="{ 'order-first lg:order-last': managementRoute.query.returnTo === 'expedition' }"
        >
          <el-card>
            <template #header>
              <div class="flex items-center">
                <el-icon class="mr-2"><User /></el-icon>
                <span>服务器账号</span>
                <router-link
                  v-if="canSelectBackend()"
                  class="ml-auto text-sm text-blue-700"
                  to="/servers?returnTo=account"
                >
                  切换服务器
                </router-link>
              </div>
            </template>

            <div class="space-y-4">
              <div class="flex flex-wrap items-center gap-2">
                <strong class="break-all" data-testid="account-server-address">{{ authStore.serverUrl }}</strong>
                <el-tag :type="authStore.isAccount ? 'success' : 'info'">{{ sessionStatus }}</el-tag>
              </div>
              <p v-if="authStore.session?.principal.kind === 'account'" class="text-sm break-all">
                账号 ID　{{ authStore.session.principal.accountId }}
              </p>
              <p
                v-if="authStore.serverInfo && !authStore.serverInfo.authModes.includes('account')"
                class="text-sm text-gray-600"
              >
                此服务器仅支持游客游玩。
              </p>
              <router-link
                v-if="isDesktop && !authStore.serverInfo"
                to="/servers?returnTo=account"
                class="text-blue-700"
              >
                连接服务器
              </router-link>
              <SeerButton v-if="recoveryState === 'failed'" @click="restoreAccount">重试连接</SeerButton>
              <p v-if="!managementWindow" class="text-sm text-gray-600">
                账号仅在此服务器有效。本地档案和队伍保存在此设备上。
              </p>
              <SeerButton v-if="authStore.isAccount" :loading="loggingOut" @click="logout"> 退出服务器账号 </SeerButton>
            </div>
          </el-card>

          <el-card v-if="accountEnabled && recoveryState === 'ready'">
            <template #header>
              <span>{{ authStore.isAccount ? '添加登录或找回方式' : '登录或创建服务器账号' }}</span>
            </template>

            <div class="space-y-4">
              <p v-if="!managementWindow" class="text-sm text-gray-600">
                {{
                  authStore.isAccount
                    ? '先验证新的方式，再将它绑定到当前服务器账号。不能用本地 UID 绑定账号。'
                    : '验证邮箱或 GitHub 身份后登录；首次验证会创建本服务器的账号。邮箱验证码不能找回未备份的本地 UID、队伍或存档。原游客席位不会转移。'
                }}
              </p>

              <div v-if="emailEnabled" class="space-y-2">
                <h3 class="font-medium">邮箱验证码</h3>
                <el-input class="seer-textbox"
                  v-model.trim="email"
                  type="email"
                  autocomplete="email"
                  placeholder="邮箱地址"
                  :disabled="accountBusy"
                />
                <SeerButton :loading="accountBusy" :disabled="!profileReady || !email.trim()" @click="requestEmailCode">
                  {{ authStore.isAccount ? '发送绑定验证码' : '发送登录验证码' }}
                </SeerButton>
                <div v-if="challengeId" class="flex flex-wrap gap-2">
                  <el-input
                    v-model.trim="emailCode"
                    class="seer-textbox max-w-48"
                    inputmode="numeric"
                    autocomplete="one-time-code"
                    placeholder="验证码"
                    :disabled="accountBusy"
                    @keyup.enter="completeEmailCode"
                  />
                  <SeerButton
                    type="primary"
                    :loading="accountBusy"
                    :disabled="!profileReady || !emailCode.trim()"
                    @click="completeEmailCode"
                  >
                    {{ challengeIntent === 'link' ? '验证并绑定' : '验证并登录' }}
                  </SeerButton>
                </div>
              </div>

              <div v-if="githubEnabled" class="space-y-2">
                <h3 class="font-medium">GitHub</h3>
                <SeerButton :loading="accountBusy" :disabled="!profileReady" @click="startGitHub">
                  {{ authStore.isAccount ? '验证并绑定 GitHub 身份' : '使用 GitHub 登录' }}
                </SeerButton>
                <p class="text-xs text-gray-500">将跳转到 GitHub 授权页面，完成验证后返回此页。</p>
              </div>
            </div>
          </el-card>

          <el-card v-if="authStore.isAccount && !managementWindow">
            <template #header><span>已绑定的登录方式</span></template>
            <div class="space-y-4">
              <p class="text-sm text-gray-600">这些身份均属于当前服务器账号。至少保留一种可用的登录或找回方式。</p>
              <div v-for="identity in authStore.identities" :key="identityKey(identity)" class="identity-row">
                <div class="min-w-0">
                  <strong>{{ identityProviderLabel(identity) }}</strong>
                  <p class="text-xs text-gray-500 break-all">{{ identity.issuer }} · {{ identity.subject }}</p>
                </div>
                <SeerButton
                  size="small"
                  type="danger"
                  plain
                  :disabled="authStore.identities.length <= 1 || accountBusy"
                  @click="unlinkIdentity(identity)"
                >
                  解绑
                </SeerButton>
              </div>
              <el-empty v-if="authStore.identities.length === 0" description="正在读取已绑定的身份" :image-size="60" />
              <p v-if="authStore.identities.length === 1" class="text-xs text-gray-500">
                这是最后一种找回方式，不能解绑。请先绑定另一种方式。
              </p>
              <el-divider />
              <SeerButton type="danger" plain :loading="accountBusy" @click="deactivateAccount"
                >停用服务器账号</SeerButton
              >
              <p class="text-xs text-gray-500">
                停用会撤销所有会话及房间权限，之后无法自行登录恢复；本地档案不会删除。
              </p>
            </div>
          </el-card>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import SeerButton from '@/components/SeerButton.vue'
import { useRouter, useRoute } from 'vue-router'
import { ref, nextTick, computed, onBeforeUnmount, onMounted, watch } from 'vue'
import type { AccountIdentity, AccountIntent } from '@arcadia-eternity/protocol'
import { ElMessage, ElMessageBox } from 'element-plus'
import { User, DocumentCopy, Edit, Check, Setting, FolderOpened, Plus } from '@element-plus/icons-vue'
import { usePlayerStore } from '@/stores/player'
import { useAuthStore } from '@/stores/auth'
import { takeBootOAuthCallback, SessionRequestError } from '@/services/serverSession'
import { isDesktop, isStaticMode } from '@/utils/env'
import { canSelectBackend } from '@/bootstrap/deployment'

const { managementWindow } = defineProps<{ managementWindow?: boolean }>()
const playerStore = usePlayerStore()
const authStore = useAuthStore()
const managementRouter = useRouter()
const managementRoute = useRoute()
watch(
  () => authStore.isAccount,
  loggedIn => {
    if (loggedIn && managementRoute.query.returnTo === 'environments')
      void managementRouter.replace('/environments?target=server')
    if (loggedIn && managementRoute.query.returnTo === 'management')
      void managementRouter.replace('/management?target=server')
  },
  { immediate: true },
)
const loggingOut = ref(false)
const accountBusy = ref(false)
const profileReady = ref(false)
const email = ref('')
const emailCode = ref('')
const challengeId = ref('')
const challengeIntent = ref<AccountIntent | null>(null)
const accountEnabled = computed(
  () => authStore.serverInfo?.authModes.includes('account') && (authStore.serverInfo.accountProviders?.length ?? 0) > 0,
)
const emailEnabled = computed(() => accountEnabled.value && authStore.serverInfo?.accountProviders?.includes('email'))
// A packaged desktop app needs a dedicated redirect bridge; the email path remains available there.
const githubEnabled = computed(
  () => !isDesktop && accountEnabled.value && authStore.serverInfo?.accountProviders?.includes('github'),
)
const recoveryState = ref<'checking' | 'failed' | 'ready'>('checking')
const sessionStatus = computed(() => {
  if (recoveryState.value === 'checking') return '正在确认登录状态'
  if (recoveryState.value === 'failed') return '暂时无法确认登录状态'
  if (!authStore.isAuthenticated) return '未登录'
  return authStore.isAccount ? '已登录' : '游客'
})

const localProfile = () => ({ id: playerStore.id, name: playerStore.name })
const ensureLocalProfile = async () => {
  await playerStore.initializePlayer()
  if (!playerStore.id || !playerStore.name) throw new Error('本地档案尚未准备好，请重试')
  profileReady.value = true
  return localProfile()
}
const identityKey = (identity: AccountIdentity) =>
  `${identity.providerId}\u0000${identity.issuer}\u0000${identity.subject}`
const identityProviderLabel = (identity: AccountIdentity) =>
  identity.providerId === 'email' ? '邮箱' : identity.providerId === 'github' ? 'GitHub' : identity.providerId

const accountError = (error: unknown): string => {
  if (error instanceof SessionRequestError) {
    if (error.status === 409) {
      if (error.code === 'LAST_ADMINISTRATOR') return '请先添加另一位管理员，再停用此账号。'
      if (error.code?.includes('LAST')) return '必须保留至少一种已验证的登录或找回方式。'
      return '该身份已绑定到其他账号，不能合并或接管。'
    }
    if (error.status === 429) return '操作过于频繁，请稍后重试。'
    if (error.status === 401 || error.status === 403) return '验证或会话已失效，请重新验证。'
    if (error.status === 410) return '验证码或登录请求已过期，请重新发起。'
    if (error.status >= 500) return '服务器暂时无法处理账号操作，请稍后重试。'
  }
  return error instanceof Error ? error.message : '账号操作失败，请重试。'
}

const requestEmailCode = async () => {
  const intent: AccountIntent = authStore.isAccount ? 'link' : 'login'
  accountBusy.value = true
  try {
    const challenge = await authStore.requestEmailCode(email.value.trim(), intent)
    challengeId.value = challenge.challengeId
    challengeIntent.value = intent
    emailCode.value = ''
    ElMessage.success('验证码已发送，请检查邮箱')
  } catch (error) {
    ElMessage.error(accountError(error))
  } finally {
    accountBusy.value = false
  }
}

const completeEmailCode = async () => {
  if (!challengeId.value || !challengeIntent.value) return
  accountBusy.value = true
  try {
    const profile = await ensureLocalProfile()
    await authStore.completeEmailCode(challengeId.value, emailCode.value.trim(), challengeIntent.value, profile)
    ElMessage.success(
      challengeIntent.value === 'link'
        ? '新的登录方式已绑定'
        : managementWindow
          ? '已登录服务器账号'
          : '已登录服务器账号，请重新加入房间',
    )
    challengeId.value = ''
    challengeIntent.value = null
    emailCode.value = ''
  } catch (error) {
    ElMessage.error(accountError(error))
  } finally {
    accountBusy.value = false
  }
}

const githubAuthorization = new AbortController()
onBeforeUnmount(() => githubAuthorization.abort())

const startGitHub = async () => {
  accountBusy.value = true
  const generation = authStore.serverGeneration
  const { signal } = githubAuthorization
  try {
    await ensureLocalProfile()
    if (signal.aborted) return
    if (generation !== authStore.serverGeneration) throw new Error('服务器已切换，请重试')
    const authorizationUrl = await authStore.startGitHub(authStore.isAccount ? 'link' : 'login', signal)
    if (signal.aborted) return
    if (generation !== authStore.serverGeneration) throw new Error('服务器已切换，请重试')
    window.location.assign(authorizationUrl)
  } catch (error) {
    if (signal.aborted) return
    ElMessage.error(accountError(error))
    accountBusy.value = false
  }
}

const unlinkIdentity = async (identity: AccountIdentity) => {
  try {
    await ElMessageBox.confirm(
      `确定解绑 ${identityProviderLabel(identity)} 身份 ${identity.subject} 吗？`,
      '解绑登录方式',
      { confirmButtonText: '解绑', cancelButtonText: '取消', type: 'warning' },
    )
  } catch {
    return
  }
  accountBusy.value = true
  try {
    await authStore.unlinkIdentity(identity)
    ElMessage.success('登录方式已解绑')
  } catch (error) {
    ElMessage.error(accountError(error))
  } finally {
    accountBusy.value = false
  }
}

const deactivateAccount = async () => {
  try {
    await ElMessageBox.confirm(
      '停用后，这个服务器账号的所有会话与房间权限都会被撤销，且无法自行登录恢复。本地档案不会删除。确定继续吗？',
      '停用服务器账号',
      { confirmButtonText: '停用账号', cancelButtonText: '取消', type: 'warning' },
    )
  } catch {
    return
  }
  accountBusy.value = true
  try {
    await authStore.deactivateAccount()
    ElMessage.success('账号已停用')
  } catch (error) {
    ElMessage.error(accountError(error))
  } finally {
    accountBusy.value = false
  }
}

const logout = async () => {
  loggingOut.value = true
  try {
    await authStore.logout()
    ElMessage.success('已退出服务器账号，本地档案已保留')
  } catch {
    ElMessage.error('退出失败，请重试')
  } finally {
    loggingOut.value = false
  }
}

// 编辑名称相关
const editingName = ref(false)
const newName = ref('')
const nameInput = ref()

// 开始编辑名称
const startEditName = async () => {
  newName.value = playerStore.name
  editingName.value = true

  // 等待DOM更新后聚焦并选择文本
  await nextTick()
  if (nameInput.value) {
    nameInput.value.focus()
    nameInput.value.select()
  }
}

// 保存名称
const saveName = () => {
  const trimmedName = newName.value.trim()

  // 如果名称为空，恢复原名称
  if (!trimmedName) {
    newName.value = playerStore.name
    editingName.value = false
    return
  }

  // 如果名称有变化，保存新名称
  if (trimmedName !== playerStore.name) {
    playerStore.setName(trimmedName)
    ElMessage.success('玩家名称已更新')
  }

  editingName.value = false
}

// 取消编辑名称
const cancelEdit = () => {
  newName.value = playerStore.name
  editingName.value = false
}

// 复制公开的档案编号
const copyPlayerId = async () => {
  try {
    await navigator.clipboard.writeText(playerStore.id)
    ElMessage.success('档案 UID 已复制到剪贴板')
  } catch {
    // 降级方案
    const textArea = document.createElement('textarea')
    textArea.value = playerStore.id
    document.body.appendChild(textArea)
    textArea.select()
    document.execCommand('copy')
    document.body.removeChild(textArea)
    ElMessage.success('档案 UID 已复制到剪贴板')
  }
}

onMounted(async () => {
  try {
    await ensureLocalProfile()
  } catch (error) {
    ElMessage.error(accountError(error))
  }
  if (!isStaticMode) await restoreAccount()
})

async function restoreAccount() {
  // Opening the local profile must not contact the deployment's default server.
  // Explicit server selection or an established session enables account discovery.
  if (isDesktop && !authStore.hasSelectedServer && !authStore.isAuthenticated) {
    recoveryState.value = 'ready'
    return
  }
  recoveryState.value = 'checking'
  try {
    await authStore.refreshAccountContext()
    recoveryState.value = 'ready'
  } catch (error) {
    recoveryState.value = 'failed'
    ElMessage.error(accountError(error))
    return
  }
  if (!profileReady.value) return
  const callback = takeBootOAuthCallback()
  if (!callback) return
  if (callback.error) {
    ElMessage.error('GitHub 授权未完成，请重新发起登录。')
    return
  }
  if (!callback.code || !callback.state) return
  accountBusy.value = true
  try {
    await authStore.completeGitHub(callback.state, callback.code, localProfile())
    ElMessage.success(managementWindow ? 'GitHub 身份验证成功' : 'GitHub 身份验证成功；如已切换账号，请重新加入房间')
  } catch (error) {
    ElMessage.error(accountError(error))
  } finally {
    accountBusy.value = false
  }
}
</script>

<style scoped>
.account-page {
  min-height: 100vh;
  background-color: #f5f5f5;
}

.container {
  max-width: 1200px;
}

code {
  font-family: 'Courier New', monospace;
  font-size: 0.9em;
}

.identity-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.75rem;
  border: 1px solid var(--el-border-color-light);
  border-radius: 6px;
}

:deep(.el-card) {
  border-radius: 8px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
}

:deep(.el-card__header) {
  background-color: #fafafa;
  border-bottom: 1px solid #ebeef5;
}
</style>
