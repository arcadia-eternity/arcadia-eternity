<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted, nextTick, useTemplateRef, inject } from 'vue'
import { Z_INDEX } from '@/constants/zIndex'
import { battleTooltipPortalKey, battleTooltipsDisabledKey } from '@/symbol/battleTooltip'

interface Props {
  portal?: boolean
  flipAbove?: boolean
  interactive?: boolean
  previewOnTap?: boolean
  position?: 'top' | 'bottom' | 'left' | 'right'
  trigger?: 'hover' | 'click' | 'focus'
  show?: boolean
  contentClass?: string
}

const props = withDefaults(defineProps<Props>(), {
  portal: false,
  interactive: false,
  position: 'bottom',
  trigger: 'hover',
  contentClass: '',
})

const emit = defineEmits<{ 'update:show': [value: boolean] }>()
const battlePortal = inject(battleTooltipPortalKey, null)
const portalContainer = computed(() => battlePortal?.container.value)
const portalScale = computed(() => battlePortal?.scale.value ?? 1)
const tooltipsDisabled = inject(battleTooltipsDisabledKey, ref(false))
const tapDuration = 4000
const holdDelay = 500
const releaseDuration = 1500
const touch = ref(false)
let closeTimer: ReturnType<typeof setTimeout> | undefined
let holdTimer: ReturnType<typeof setTimeout> | undefined
let press: PointerEvent | undefined
let suppressClick = false

function dismiss() {
  clearTimeout(closeTimer)
  clearTimeout(holdTimer)
  press = undefined
  showTooltip.value = false
  emit('update:show', false)
}
function disableLeavingTooltip(element: Element) {
  element.setAttribute('inert', '')
}
const showTooltip = ref(!!props.show && !tooltipsDisabled.value)
const tooltipRef = useTemplateRef('tooltipRef')
const triggerRef = useTemplateRef('triggerRef')
const portalPoint = ref({ x: 0, y: 0, scale: 1 })
const flipped = ref(false)
const placement = computed(() => (flipped.value ? 'top' : props.position))

function detailBounds(container?: HTMLElement | null) {
  const host = container?.getBoundingClientRect()
  const portrait = container?.querySelector('.battle-portrait')
  if (portrait && host) {
    const gap = 5 * portalScale.value
    const top = portrait.querySelector('.battle-status--right')?.getBoundingClientRect().bottom ?? host.top
    const bottom = portrait.querySelector('.battle-status--left')?.getBoundingClientRect().top ?? host.bottom
    return { host, gap, left: host.left + gap, right: host.right - gap, top: top + gap, bottom: bottom - gap }
  }
  const hud = container?.querySelector('.battle-hud')?.getBoundingClientRect()
  const dock = container?.querySelector('.battle-dock')?.getBoundingClientRect()
  const leftRoster = container?.querySelector('.battle-roster--left')?.getBoundingClientRect()
  const rightRoster = container?.querySelector('.battle-roster--right')?.getBoundingClientRect()
  const marks = container?.querySelectorAll('.battle-status__marks') ?? []
  const gap = 8 * portalScale.value
  return {
    host,
    gap,
    left: (leftRoster?.right ?? host?.left ?? 0) + gap,
    right: (rightRoster?.left ?? host?.right ?? window.innerWidth) - gap,
    top: Math.max(hud?.bottom ?? host?.top ?? 0, ...Array.from(marks, row => row.getBoundingClientRect().bottom)) + gap,
    bottom: (dock?.top ?? host?.bottom ?? window.innerHeight) - gap,
  }
}

// 偏移量，只在需要调整位置时使用
const dynamicOffset = ref({ x: 0, y: 0 })

// 检测并调整tooltip位置以防止超出视窗边界
const adjustTooltipPosition = async () => {
  if (!showTooltip.value || !tooltipRef.value) return

  await nextTick()
  if (!showTooltip.value || !tooltipRef.value) return

  const tooltip = tooltipRef.value
  if (props.portal && triggerRef.value) {
    const anchor = triggerRef.value.getBoundingClientRect()
    const { host, gap, left, right, top, bottom } = detailBounds(portalContainer.value)
    const scale =
      battlePortal && bottom > top
        ? Math.min(portalScale.value, (bottom - top) / tooltip.offsetHeight, (right - left) / tooltip.offsetWidth)
        : 1
    const width = tooltip.offsetWidth * scale
    const height = tooltip.offsetHeight * scale
    let x = anchor.left + (anchor.width - width) / 2
    let y = anchor.bottom + gap
    const above = anchor.top - height - gap
    flipped.value = props.flipAbove && props.position === 'bottom' && y + height > bottom && above >= top
    if (placement.value === 'top') y = above
    if (props.position === 'left' || props.position === 'right') {
      x = props.position === 'left' ? anchor.left - width - gap : anchor.right + gap
      y = anchor.top + (anchor.height - height) / 2
    }
    portalPoint.value = {
      x: Math.max(left, Math.min(x, right - width)) - (host?.left ?? 0),
      y: Math.max(top, Math.min(y, bottom - height)) - (host?.top ?? 0),
      scale,
    }
    return
  }
  const tooltipRect = tooltip.getBoundingClientRect()
  const viewport = {
    width: window.innerWidth,
    height: window.innerHeight,
  }

  // 重置偏移量
  let offsetX = 0
  let offsetY = 0

  // 检查水平边界
  if (tooltipRect.left < 0) {
    // 左边界溢出
    offsetX = -tooltipRect.left + 8 // 留8px间距
  } else if (tooltipRect.right > viewport.width) {
    // 右边界溢出
    offsetX = viewport.width - tooltipRect.right - 8 // 留8px间距
  }

  // 检查垂直边界
  if (tooltipRect.top < 0) {
    // 上边界溢出
    offsetY = -tooltipRect.top + 8 // 留8px间距
  } else if (tooltipRect.bottom > viewport.height) {
    // 下边界溢出
    offsetY = viewport.height - tooltipRect.bottom - 8 // 留8px间距
  }

  // 只有在需要调整时才设置偏移量
  dynamicOffset.value = { x: offsetX, y: offsetY }
}

// CSS类名计算
const tooltipClasses = computed(() => {
  // 使用常量确保始终在所有战斗组件之上
  // PetSprite(5) < PetButton(45) < SkillButton(30) < BattleStatus(40) < Mark(50) < Tooltip(200)
  const pointerEvents = props.interactive && !touch.value ? 'pointer-events-auto' : 'pointer-events-none'
  if (props.portal) return `${portalContainer.value ? 'absolute' : 'fixed'} w-max ${pointerEvents} z-[2000]`
  const baseClasses = `absolute w-max ${pointerEvents} z-[${Z_INDEX.TOOLTIP}]`
  const positionClasses = {
    bottom: 'top-full left-1/2 -translate-x-1/2 mt-2',
    top: 'bottom-full left-1/2 -translate-x-1/2 mb-2',
    right: 'left-full top-1/2 -translate-y-1/2 ml-2',
    left: 'right-full top-1/2 -translate-y-1/2 mr-2',
  }
  return `${baseClasses} ${positionClasses[props.position]}`
})

// 动态样式，包含偏移量
const tooltipStyle = computed(() => {
  if (props.portal)
    return {
      left: `${portalPoint.value.x}px`,
      top: `${portalPoint.value.y}px`,
      transform: `scale(${portalPoint.value.scale})`,
      transformOrigin: 'top left',
    }
  return {
    translate: `${dynamicOffset.value.x}px ${dynamicOffset.value.y}px`,
  }
})

const arrowClasses = computed(() => {
  return {
    'top-0 left-1/2 -translate-x-1/2 -mt-2.5': placement.value === 'bottom',
    'bottom-0 left-1/2 -translate-x-1/2 -mb-2.5': placement.value === 'top',
    'right-0 top-1/2 -translate-y-1/2 -mr-2.5': props.position === 'left',
    'left-0 top-1/2 -translate-y-1/2 -ml-2.5': props.position === 'right',
  }
})

function closeAfter(delay: number) {
  clearTimeout(closeTimer)
  closeTimer = setTimeout(dismiss, delay)
}

function startPress(event: PointerEvent) {
  if (!battlePortal || !event.isPrimary || tooltipsDisabled.value) return
  touch.value = event.pointerType === 'touch'
  suppressClick = false
  if (!touch.value) return
  clearTimeout(closeTimer)
  press = event
  holdTimer = setTimeout(() => {
    suppressClick = true
    showTooltip.value = true
    emit('update:show', true)
  }, holdDelay)
}

function movePress(event: PointerEvent) {
  if (!press || event.pointerId !== press.pointerId) return
  if (Math.hypot(event.clientX - press.clientX, event.clientY - press.clientY) > 10) {
    suppressClick = true
    dismiss()
  }
}

function endPress(event: PointerEvent) {
  if (!press || event.pointerId !== press.pointerId) return
  clearTimeout(holdTimer)
  press = undefined
  if (event.type === 'pointercancel') {
    dismiss()
  } else if (suppressClick) {
    closeAfter(releaseDuration)
  } else if (battlePortal?.toggleOnTap) {
    // A mark can sit inside a selectable move. Consume the synthesized click.
    suppressClick = true
    if (showTooltip.value) dismiss()
    else showTooltip.value = true
  } else if (props.previewOnTap) {
    if (showTooltip.value) dismiss()
    else {
      showTooltip.value = true
      closeAfter(tapDuration)
    }
  } else if (showTooltip.value) closeAfter(tapDuration)
}

function guardClick(event: MouseEvent) {
  if (!suppressClick || event.detail === 0) return
  event.preventDefault()
  event.stopPropagation()
  suppressClick = false
}

function outsidePress(event: PointerEvent) {
  const path = event.composedPath()
  if (triggerRef.value && path.includes(triggerRef.value)) return
  if (tooltipRef.value && path.includes(tooltipRef.value)) return
  dismiss()
}

watch(showTooltip, (visible, _, onCleanup) => {
  if (!visible) return
  void nextTick(adjustTooltipPosition)
  if (!battlePortal) return
  document.addEventListener('pointerdown', outsidePress, true)
  onCleanup(() => document.removeEventListener('pointerdown', outsidePress, true))
})

function pointerHover(event: PointerEvent, hovered: boolean) {
  if (event.pointerType === 'touch') return
  touch.value = false
  toggleTooltip(hovered)
}

function focusTrigger(event: FocusEvent) {
  if (touch.value && !(event.target as HTMLElement).matches(':focus-visible')) return
  touch.value = false
  toggleTooltip(true)
}

function toggleTooltip(show: boolean) {
  if (tooltipsDisabled.value || touch.value || (props.show && showTooltip.value) || props.trigger !== 'hover') return
  clearTimeout(closeTimer)
  if (!show && props.interactive) {
    closeAfter(180)
    return
  }
  showTooltip.value = show
}

watch(
  () => props.show,
  newShow => {
    clearTimeout(closeTimer)
    showTooltip.value = !!newShow && !tooltipsDisabled.value
    if (showTooltip.value && touch.value && !press) closeAfter(tapDuration)
  },
)

// Portaled details must close when an overlay takes control of the battle.
watch(tooltipsDisabled, disabled => {
  if (disabled) dismiss()
})

watch(portalScale, adjustTooltipPosition, { flush: 'post' })
let resizeObserver: ResizeObserver | null = null
watch(tooltipRef, (current, previous) => {
  if (previous) resizeObserver?.unobserve(previous)
  if (current) resizeObserver?.observe(current)
})

onMounted(() => {
  resizeObserver = new ResizeObserver(() => {
    if (showTooltip.value) {
      adjustTooltipPosition()
    }
  })
  resizeObserver.observe(portalContainer.value ?? document.body)
  if (tooltipRef.value) {
    resizeObserver.observe(tooltipRef.value)
    adjustTooltipPosition()
  }
  window.addEventListener('scroll', adjustTooltipPosition, true)
})

onUnmounted(() => {
  clearTimeout(closeTimer)
  clearTimeout(holdTimer)
  window.removeEventListener('scroll', adjustTooltipPosition, true)
  if (resizeObserver) {
    resizeObserver.disconnect()
  }
})
</script>

<template>
  <div
    ref="triggerRef"
    class="relative inline-block"
    :class="{ 'battle-detail-trigger': battlePortal }"
    @pointerenter="pointerHover($event, true)"
    @pointerleave="pointerHover($event, false)"
    @pointerdown.capture="startPress"
    @pointermove="movePress"
    @pointerup="endPress"
    @pointercancel="endPress"
    @contextmenu="touch && $event.preventDefault()"
    @click.capture="guardClick"
    @focusin="focusTrigger"
    @focusout="toggleTooltip(false)"
    @keydown.esc="dismiss"
  >
    <slot name="trigger" />

    <!-- 直接使用CSS定位的tooltip -->
    <Teleport :to="portalContainer ?? 'body'" :disabled="!portal">
      <transition name="fade" @before-leave="disableLeavingTooltip">
        <div
          v-if="showTooltip && !tooltipsDisabled"
          ref="tooltipRef"
          :class="tooltipClasses"
          :style="tooltipStyle"
          role="tooltip"
          @pointerenter="interactive && pointerHover($event, true)"
          @pointerleave="interactive && pointerHover($event, false)"
          @focusin="interactive && toggleTooltip(true)"
          @focusout="interactive && toggleTooltip(false)"
        >
          <div
            class="battle-tooltip relative bg-black/90 text-white p-4 rounded-xl min-w-[280px] shadow-2xl shadow-black/30 backdrop-blur-sm border border-white/10"
            :class="contentClass || 'max-w-[320px]'"
          >
            <!-- 对话框箭头 -->
            <div class="absolute w-3 h-3" :class="arrowClasses">
              <div
                class="w-full h-full bg-black/90"
                :class="{
                  'clip-path-triangle-bottom': placement === 'top',
                  'clip-path-triangle-top': placement === 'bottom',
                  'clip-path-triangle-right': props.position === 'left',
                  'clip-path-triangle-left': props.position === 'right',
                }"
              ></div>
            </div>

            <slot />
          </div>
        </div>
      </transition>
    </Teleport>
  </div>
</template>

<style scoped>
.battle-detail-trigger {
  -webkit-touch-callout: none;
  user-select: none;
}
.clip-path-triangle-bottom {
  clip-path: polygon(50% 100%, 0 0, 100% 0);
}
.clip-path-triangle-top {
  clip-path: polygon(50% 0%, 0 100%, 100% 100%);
}
.clip-path-triangle-right {
  clip-path: polygon(100% 50%, 0 0, 0 100%);
}
.clip-path-triangle-left {
  clip-path: polygon(0 50%, 100% 0, 100% 100%);
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.3s ease;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

.fade-leave-active {
  pointer-events: none;
}
</style>
