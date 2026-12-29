<script setup lang="ts">
import { ref, computed, watch, onUnmounted, useTemplateRef, inject } from 'vue'
import { Z_INDEX } from '@/constants/zIndex'
import { battleTooltipPortalKey, battleTooltipsDisabledKey } from '@/symbol/battleTooltip'

interface Props {
  disabled?: boolean
  portal?: boolean
  flipAbove?: boolean
  interactive?: boolean
  instant?: boolean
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
const blocked = inject(battleTooltipsDisabledKey, ref(false))
const tooltipsDisabled = computed(() => props.disabled || blocked.value)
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
const portalPoint = ref({ x: 0, y: 0, scale: 1, anchor: 0, flip: false })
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
const adjustTooltipPosition = () => {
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
    const horizontal = props.position === 'left' || props.position === 'right'
    let x = anchor.left + (anchor.width - width) / 2
    if (props.instant && !horizontal) x = anchor.left - 12 * scale
    let y = anchor.bottom + gap
    const above = anchor.top - height - gap - (props.instant ? 8 * scale : 0)
    flipped.value = !!props.flipAbove && props.position === 'bottom' && y + height > bottom && above >= top
    if (placement.value === 'top') y = above
    if (horizontal) {
      x = props.position === 'left' ? anchor.left - width - gap : anchor.right + gap
      y = anchor.top + (anchor.height - height) / 2
    }
    x = Math.max(left, Math.min(x, right - width))
    y = Math.max(top, Math.min(y, bottom - height))
    const center = horizontal ? anchor.top + anchor.height / 2 - y : anchor.left + anchor.width / 2 - x
    const extent = horizontal ? height : width
    portalPoint.value = {
      x: x - (host?.left ?? 0),
      y: y - (host?.top ?? 0),
      scale,
      flip: anchor.left - x > width / 3,
      anchor: Math.max(18, Math.min(center / scale, extent / scale - 18)),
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
      '--tip-anchor': `${portalPoint.value.anchor}px`,
      '--tip-flip': portalPoint.value.flip ? -1 : 1,
    }
  return {
    translate: `${dynamicOffset.value.x}px ${dynamicOffset.value.y}px`,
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

function pointerHover(event: PointerEvent, hovered: boolean) {
  if (event.pointerType === 'touch') return
  touch.value = false
  if (props.instant && !hovered) return dismiss()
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

// The battle viewport owns its size. Only a visible tip needs a content observer.
watch(
  tooltipRef,
  (el, _, onCleanup) => {
    if (!el) return
    const observer = new ResizeObserver(adjustTooltipPosition)
    observer.observe(el)
    if (!battlePortal?.size) observer.observe(portalContainer.value ?? document.body)
    const stop = watch([portalScale, () => battlePortal?.size?.value], adjustTooltipPosition, { flush: 'post' })
    window.addEventListener('scroll', adjustTooltipPosition, true)
    if (battlePortal) document.addEventListener('pointerdown', outsidePress, true)
    adjustTooltipPosition()
    onCleanup(() => {
      stop()
      observer.disconnect()
      window.removeEventListener('scroll', adjustTooltipPosition, true)
      if (battlePortal) document.removeEventListener('pointerdown', outsidePress, true)
    })
  },
  { flush: 'post' },
)

onUnmounted(() => {
  clearTimeout(closeTimer)
  clearTimeout(holdTimer)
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
      <transition name="fade" :css="!instant" @before-leave="disableLeavingTooltip">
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
            class="battle-tooltip seer-tooltip"
            :class="[instant ? 'battle-tooltip--game' : 'seer-tooltip--compact', contentClass || 'max-w-[320px]']"
          >
            <span v-if="instant" class="battle-tip-tail" :class="`battle-tip-tail--${placement}`" />
            <slot />
          </div>
        </div>
      </transition>
    </Teleport>
  </div>
</template>

<style scoped>
.battle-tooltip--game {
  position: relative;
  min-width: 320px;
  padding: 12px 14px;
  color: #fff;
  font: 15px/1.45 var(--battle-body);
}
.battle-tooltip--game.pet-tip {
  --tip-fill: var(--seer-deep);
  --tip-line: var(--seer-cyan);
  width: max-content;
  padding: 14px;
  border-radius: 10px;
}
.pet-tip :deep(.moves) {
  width: 504px;
}
/* UI_FightSkillTip #446: fixed 41px left slice contains the pointer. */
.battle-tooltip--game.skill-description {
  width: max-content;
  min-width: 216px;
  max-width: var(--tip-width, 216px);
  min-height: 188px; /* 176px body plus the nine-sliced pointer */
  padding: 13px 16px 24px;
  background: none;
  border: none;
  box-shadow: none;
  isolation: isolate;
}
.skill-description::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  border-image: url('../../assets/battle/skill-tip.svg?inline') 11 14 22 41 fill / 11px 14px 22px 41px;
  transform: scaleX(var(--tip-flip));
}
.battle-tooltip--game.mark-tip {
  --tip-fill: var(--seer-deep);
  --tip-line: var(--seer-cyan);
  min-width: 190px;
  max-width: 280px;
  padding: 10px 13px;
}
.pet-stats-tip .battle-tip-tail,
.mark-tip .battle-tip-tail,
.skill-description .battle-tip-tail {
  display: none;
}
.battle-tooltip--game :deep(h3) {
  color: #62f6ff;
  font: 18px/1.25 var(--battle-title);
}
.battle-tooltip--game :deep(h4) {
  color: #ffeb43;
  font-family: var(--battle-title);
  font-weight: normal;
}
.battle-tooltip--game :deep(:is(.border-t, .border-b)) {
  border-color: #277484;
}
.battle-tip-tail {
  position: absolute;
  width: 16px;
  height: 16px;
  background: var(--tip-fill);
  border: solid var(--tip-line);
  border-width: 0 0 2px 2px;
  box-shadow: -2px 2px #020913;
}
.battle-tip-tail--top {
  left: var(--tip-anchor);
  bottom: -9px;
  transform: translateX(-50%) skewY(-5deg) rotate(-45deg);
}
.battle-tip-tail--bottom {
  left: var(--tip-anchor);
  top: -9px;
  transform: translateX(-50%) rotate(135deg);
}
.battle-tip-tail--right {
  top: var(--tip-anchor);
  left: -9px;
  transform: translateY(-50%) rotate(45deg);
}
.battle-tip-tail--left {
  top: var(--tip-anchor);
  right: -9px;
  transform: translateY(-50%) rotate(225deg);
}
.battle-detail-trigger {
  -webkit-touch-callout: none;
  user-select: none;
}
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.14s ease;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

.fade-leave-active {
  pointer-events: none;
}
</style>
