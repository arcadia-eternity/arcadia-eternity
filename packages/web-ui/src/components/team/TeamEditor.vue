<template>
  <el-card v-if="!isInitialized" shadow="never" aria-busy="true" class="m-4">
    <template #header><h1 class="font-medium">队伍编辑器</h1></template>
    <el-skeleton animated :rows="3" aria-label="正在加载队伍" />
  </el-card>

  <!-- 主要内容 -->
  <div v-else ref="editorRoot" class="team-editor seer-controls" :class="{ 'min-h-screen': !compact }">
    <!-- 头部信息栏 -->
    <header v-if="!compact" class="editor-header" :inert="environmentBusy">
      <div class="head-inner">
        <h1>队伍编辑器</h1>
        <slot name="teams"
          ><span>{{ delegate.subtitle?.value || currentTeamName }}</span></slot
        >
        <div class="ml-auto flex gap-1">
          <el-button v-if="delegate.storageRoute" :tag="RouterLink" :to="delegate.storageRoute" text :icon="Box"
            >仓库管理</el-button
          >
          <el-dropdown popper-class="seer-menu" v-if="delegate.clear" trigger="click" @command="clearAllData">
            <el-button text :icon="MoreFilled" aria-label="数据管理" />
            <template #dropdown
              ><el-dropdown-menu
                ><el-dropdown-item command="clear">{{ delegate.clearLabel }}</el-dropdown-item></el-dropdown-menu
              ></template
            >
          </el-dropdown>
        </div>
      </div>
    </header>

    <div
      v-if="!compact || !teamValidationResult.isValid || teamValidationResult.warnings.length"
      class="check-line"
      :class="{ valid: teamValidationResult.isValid && !teamValidationResult.warnings.length }"
    >
      <el-alert v-if="isValidating" type="info" title="正在验证队伍" show-icon :closable="false" />
      <el-alert
        v-else-if="teamValidationResult.isValid"
        type="success"
        title="队伍验证通过"
        show-icon
        :closable="false"
      >
        <ul v-if="teamValidationResult.warnings.length">
          <li v-for="warning in teamValidationResult.warnings" :key="warning.code">{{ warning.message }}</li>
        </ul>
      </el-alert>
      <el-alert v-else type="error" show-icon :closable="false">
        <template #title>
          队伍未通过基本检查
          <el-button
            v-if="teamValidationResult.errors.length > 1"
            size="small"
            link
            type="danger"
            :aria-expanded="showValidationDetails"
            @click="showValidationDetails = !showValidationDetails"
          >
            {{ showValidationDetails ? '收起' : '详情' }}（{{ teamValidationResult.errors.length }}）
          </el-button>
        </template>
        <ul v-if="teamValidationResult.errors.length === 1 || showValidationDetails" class="space-y-1">
          <li v-for="(error, index) in teamValidationResult.errors" :key="error.code + index">
            <el-button link type="danger" class="validation-issue" @click="handleErrorClick(error)">
              {{ error.message }}
              <span v-if="error.objectId" class="ml-2"
                >相关精灵 {{ getPetNameById(error.objectId) || error.objectId }}</span
              >
              <span v-if="error.context" class="ml-2">{{ formatErrorContext(error.context) }}</span>
            </el-button>
          </li>
        </ul>
      </el-alert>
    </div>

    <main
      class="workbench"
      :class="{ compact, 'browse-mode': section === 'library', 'appearance-mode': section === 'skin' }"
    >
      <aside class="roster">
        <el-card shadow="never">
          <template #header>
            <div class="section-header">
              <h2 class="font-medium">当前队伍</h2>
              <el-text size="small">{{ currentTeam.length }}/{{ teamCapacity }} 只精灵</el-text>
              <el-button text circle :icon="InfoFilled" aria-label="队伍操作帮助" @click="showHelp = true" />
            </div>
            <slot name="environment" />
            <el-switch
              v-if="currentTeam.length > 1"
              v-model="sortLocked"
              size="small"
              active-text="锁定拖动"
              aria-label="锁定顺序"
            />
          </template>
          <div class="space-y-2" :inert="environmentBusy">
            <Sortable
              :list="currentTeam"
              item-key="id"
              :options="{
                animation: 150,
                delayOnTouchOnly: true,
                delay: 260,
                touchStartThreshold: 5,
                handle: '.drag-handle',
                disabled: sortLocked || currentTeam.length <= 1,
                group: 'pets',
                ghostClass: 'sortable-ghost',
                chosenClass: 'sortable-chosen',
                dragClass: 'sortable-drag',
              }"
              @start="onStart"
              @end="handleDragEnd"
              class="members"
            >
              <template #item="{ element: pet }">
                <div
                  :key="pet.id"
                  class="team-member drag-handle"
                  :aria-current="selectedPetId === pet.id"
                  tabindex="0"
                  @keydown.enter.self.prevent="selectMember(pet.id)"
                  @keydown.space.self.prevent="selectMember(pet.id)"
                  :class="{ 'is-selected': selectedPetId === pet.id }"
                  @click="selectMember(pet.id)"
                >
                  <div class="flex items-center space-x-2">
                    <div class="flex-shrink-0">
                      <PetIcon
                        :skin-id="pet.skinId"
                        :id="gameDataStore.getSpecies(pet.species)?.num"
                        :species="gameDataStore.getSpecies(pet.species)"
                        :is-unknown="!gameDataStore.getSpecies(pet.species)"
                        class="w-10 h-10"
                      />
                    </div>
                    <div class="flex-1 min-w-0">
                      <div class="flex items-center space-x-1">
                        <ElementIcon
                          v-for="kind in teamElements(pet.species)"
                          :key="kind"
                          :element="kind"
                          :size="14"
                          class="member-element flex-shrink-0"
                        />
                        <p class="text-xs font-medium text-(--el-text-color-primary) truncate">
                          {{
                            pet.skinId && gameDataStore.getSpecies(pet.species)
                              ? contentName(pet.species, 'species')
                              : pet.name
                          }}
                        </p>
                      </div>
                      <UnresolvedSpecies
                        v-if="!gameDataStore.getSpecies(pet.species)"
                        :species="pet.species"
                        :origin="delegate.originFor?.(pet)"
                      />
                      <small v-else class="member-meta"
                        >Lv.{{ pet.level }} · {{ pet.skills.length }}招
                        <span v-if="currentTeam[0]?.id === pet.id">首发</span></small
                      >
                      <small v-if="invalidMembers.has(pet.id)" class="member-error">待调整</small>
                    </div>
                    <el-button
                      class="member-tool"
                      text
                      circle
                      size="small"
                      :icon="Top"
                      aria-label="设置为首发"
                      title="设置为首发"
                      @click.stop="setAsStarter(pet.id)"
                    />
                    <el-button
                      class="member-tool"
                      text
                      circle
                      size="small"
                      type="danger"
                      :icon="Delete"
                      :aria-label="delegate.removeLabel || '移出队伍'"
                      :title="delegate.removeLabel || '移出队伍'"
                      @click.stop="handleDeletePet(pet.id)"
                    />
                  </div>
                </div>
              </template>
            </Sortable>

            <el-button class="w-full" :icon="Plus" :disabled="currentTeam.length >= teamCapacity" @click="addNewPet()"
              >添加精灵</el-button
            >
          </div>
        </el-card>
      </aside>
      <nav class="editor-nav" :inert="environmentBusy">
        <button
          v-if="!compact"
          class="browse-toggle seer-tab"
          :aria-pressed="section === 'library'"
          @click="section = 'library'"
        >
          精灵库
        </button>
        <button class="seer-tab" :aria-pressed="section === 'build'" @click="section = 'build'">战斗配置</button>
        <button class="seer-tab" :aria-pressed="section === 'skin'" :disabled="!selectedPet" @click="section = 'skin'">
          外观
        </button>
        <div v-if="selectedPet" class="ml-auto flex gap-1">
          <el-button
            text
            :icon="ArrowLeft"
            aria-label="前移一位"
            :disabled="memberIndex <= 0"
            @click="moveMember(-1)"
          />
          <el-button
            text
            :icon="ArrowRight"
            aria-label="后移一位"
            :disabled="memberIndex >= currentTeam.length - 1"
            @click="moveMember(1)"
          />
        </div>
        <div v-if="!compact" class="team-action-bar" :inert="environmentBusy">
          <div v-if="delegate.stale?.value" class="team-save-impact" role="alert">
            仓库成员或引用关系已变更。可先导出配法，再放弃草稿以载入当前队伍。
          </div>
          <div v-else-if="delegate.affected?.value.length" class="team-save-impact" role="status">
            修改原精灵会同步到：{{ delegate.affected.value.join('、') }}
          </div>
          <div class="team-actions">
            <el-button v-if="delegate.save" :disabled="delegate.stale?.value" type="primary" @click="saveCurrentTeam()">
              {{ delegate.affected?.value.length ? '复制一只给本队' : delegate.saveLabel || '保存' }}
            </el-button>
            <el-button
              v-if="delegate.affected?.value.length"
              :disabled="delegate.stale?.value"
              @click="saveCurrentTeam('original')"
              >修改原精灵</el-button
            >
            <el-button
              v-if="delegate.discardDraft && (delegate.affected?.value.length || delegate.stale?.value)"
              text
              @click="delegate.discardDraft()"
              >放弃草稿</el-button
            >
            <el-dropdown
              popper-class="seer-menu"
              v-if="isMobile"
              trigger="click"
              placement="bottom-end"
              @command="handleTeamAction"
            >
              <el-button text aria-label="更多操作">更多</el-button>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item v-if="delegate.exportTeam" command="export">导出</el-dropdown-item>
                  <el-dropdown-item v-if="delegate.importTeam" command="import">导入</el-dropdown-item>
                  <el-dropdown-item command="help">使用教程</el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
            <template v-else>
              <el-button v-if="delegate.exportTeam" text @click="handleExportTeamConfig">导出</el-button>
              <el-button v-if="delegate.importTeam" text @click="importTeamConfig">导入</el-button>
              <el-button text :icon="InfoFilled" aria-label="使用教程" title="使用教程" @click="showHelp = true" />
            </template>
          </div>
        </div>
      </nav>
      <SpeciesLibrary
        v-if="!compact"
        :inert="environmentBusy"
        :full="currentTeam.length >= teamCapacity"
        :current="selectedPet?.species"
        @add="addNewPet"
        @replace="previewSpeciesChange"
      />
      <div class="configuration" :inert="environmentBusy" v-if="selectedPet">
        <SkinPicker v-if="section === 'skin'" :pet="selectedPet" :species="currentSpecies" @select="selectAppearance">
          <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm" data-testid="skin-combat-stats">
            <strong>{{ contentName(selectedPet.species, 'species') }} · Lv.{{ selectedPet.level }}</strong>
            <span v-for="stat in statList" :key="stat"
              >{{ statChineseMap[stat] }} {{ computedStats[stat]?.total ?? '—' }}</span
            >
          </div>
        </SkinPicker>
        <div v-else class="build-sections">
          <BuildRecommendations
            v-if="currentSpecies?.presets?.length"
            :pet="selectedPet"
            :team="currentTeam"
            :presets="currentSpecies.presets"
            :format="formatBuildValue"
            @apply="applyConfiguration"
          />
          <div v-if="canUndoConfiguration && !configurationUndo?.training" class="flex justify-end">
            <el-button link type="primary" @click="undoConfiguration">撤销配置</el-button>
          </div>
          <el-alert
            v-if="otherMissingContent.length"
            title="当前对局缺少内容"
            type="warning"
            show-icon
            :closable="false"
            data-testid="missing-team-content"
          >
            <p>此队伍暂时无法出战，仍可保存和导出原始配置。</p>
            <ul class="text-sm mt-2 space-y-2">
              <li v-for="item in otherMissingContent" :key="item.kind">
                {{ item.message }}
              </li>
            </ul>
          </el-alert>
          <el-card shadow="never">
            <template #header>
              <div class="section-header">
                <div class="flex items-center flex-wrap gap-2">
                  <h3 class="font-medium">基础信息</h3>
                  <el-text v-if="delegate.storageRoute" size="small" type="info" :title="selectedPet.id">
                    #{{ selectedPet.id.slice(-8) }}
                  </el-text>
                </div>
                <div>
                  <el-button size="small" :icon="StarFilled" @click="setAsStarter(selectedPet.id)">设置首发</el-button>
                  <el-button size="small" type="danger" plain :icon="Delete" @click="handleDeletePet(selectedPet.id)">{{
                    delegate.removeLabel || '移出队伍'
                  }}</el-button>
                </div>
              </div>
            </template>
            <el-form label-position="top" @submit.prevent>
              <!-- 第一行：精灵名称和种族 -->
              <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                <el-form-item label="精灵名称">
                  <el-input v-model="selectedPet.name" aria-label="精灵名称" type="text" placeholder="输入精灵名称" />
                </el-form-item>
                <el-form-item label="种族">
                  <el-select-v2
                    v-bind="seerSelect"
                    :model-value="selectedPet.species"
                    data-team-field="species"
                    :options="speciesOptions"
                    :item-height="42"
                    @update:model-value="previewSpeciesChange"
                    placeholder="选择种族"
                    filterable
                    class="w-full"
                    style="width: 100%"
                  >
                    <template #default="{ item }">
                      <div class="flex h-full items-center gap-2">
                        <PetIcon :id="item.num" :species="item" class="size-8 shrink-0" />
                        <span class="truncate">{{ item.label }}</span>
                        <ElementIcon
                          v-for="kind in item.elements"
                          :key="kind"
                          :element="kind"
                          :size="16"
                          class="shrink-0"
                        />
                        <span class="ml-auto text-xs text-(--seer-sub)">#{{ item.num }}</span>
                      </div>
                    </template>
                  </el-select-v2>
                  <el-button v-if="canUndoSpecies" link type="primary" @click="restoreSpecies">撤销更换种族</el-button>
                </el-form-item>
              </div>

              <!-- 第二行：基础属性 -->
              <div class="basic-dimensions">
                <el-form-item label="等级">
                  <el-input-number
                    controls-position="right"
                    style="width: 100%"
                    aria-label="等级"
                    :model-value="selectedPet.level"
                    @update:model-value="
                      value => {
                        if (selectedPet && value != null) selectedPet.level = value
                      }
                    "
                    :min="1"
                    :max="trainingLimits.level"
                  />
                </el-form-item>
                <el-form-item label="性别">
                  <span v-if="currentSpecies?.genderRatio === 'Fusion'">{{ genderNames[Gender.Fusion] }}</span>
                  <el-select-v2
                    v-bind="seerSelect"
                    v-else
                    v-model="selectedPet.gender"
                    :options="genderOptions"
                    :disabled="!currentSpecies?.genderRatio"
                    placeholder="选择性别"
                    class="w-full"
                    style="width: 100%"
                  >
                    <template #default="{ item }">
                      <div class="flex items-center space-x-1">
                        <GenderIcon :gender="item.value" aria-hidden="true" />
                        <span class="text-xs font-medium">{{ item.label }}</span>
                      </div>
                    </template>
                  </el-select-v2>
                </el-form-item>
                <el-form-item label="身高">
                  <el-input-number
                    controls-position="right"
                    style="width: 100%"
                    aria-label="身高"
                    :model-value="selectedPet.height"
                    @update:model-value="
                      value => {
                        if (selectedPet && value != null) selectedPet.height = value
                      }
                    "
                    :min="currentSpecies?.heightRange[0]"
                    :max="currentSpecies?.heightRange[1]"
                  />
                </el-form-item>
                <el-form-item label="体重">
                  <el-input-number
                    controls-position="right"
                    style="width: 100%"
                    aria-label="体重"
                    :model-value="selectedPet.weight"
                    @update:model-value="
                      value => {
                        if (selectedPet && value != null) selectedPet.weight = value
                      }
                    "
                    :min="currentSpecies?.weightRange[0]"
                    :max="currentSpecies?.weightRange[1]"
                  />
                </el-form-item>
              </div>
            </el-form>
          </el-card>

          <el-card shadow="never">
            <template #header><h3 class="font-medium">技能配置</h3></template>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
              <!-- 特性选择 -->
              <div v-if="currentSpecies?.ability.length || selectedPet.ability">
                <label class="block text-xs font-medium text-(--el-text-color-regular) mb-1">特性</label>
                <el-select-v2
                  v-bind="seerSelect"
                  v-model="selectedPet.ability"
                  data-team-field="ability"
                  :options="abilitySelectOptions"
                  :disabled="!currentSpecies"
                  placeholder="选择特性"
                  clearable
                  class="w-full"
                  style="width: 100%"
                  :height="300"
                  :item-height="80"
                >
                  <template #default="{ item }">
                    <div class="flex flex-col gap-1 py-1 min-w-0">
                      <div class="text-sm font-medium text-(--el-text-color-primary) truncate">{{ item.label }}</div>
                      <div
                        class="text-xs text-(--el-text-color-secondary) leading-relaxed break-words whitespace-normal line-clamp-2"
                      >
                        {{ item.description }}
                      </div>
                    </div>
                  </template> </el-select-v2
                ><ContentDescription
                  v-if="selectedPet.ability"
                  class="move-summary"
                  namespace="mark"
                  :content-id="selectedPet.ability"
                  :fallback="contentDescription(selectedPet.ability, ['mark', 'mark_ability', 'mark_emblem'])"
                />
              </div>

              <!-- 纹章选择 -->
              <div v-if="currentSpecies?.emblem.length || selectedPet.emblem">
                <label class="block text-xs font-medium text-(--el-text-color-regular) mb-1">纹章</label>
                <el-select-v2
                  v-bind="seerSelect"
                  v-model="selectedPet.emblem"
                  data-team-field="emblem"
                  :options="emblemSelectOptions"
                  placeholder="选择纹章"
                  clearable
                  class="w-full"
                  style="width: 100%"
                  :height="300"
                  :item-height="80"
                >
                  <template #default="{ item }">
                    <div class="flex flex-col gap-1 py-1 min-w-0">
                      <div class="text-sm font-medium text-(--el-text-color-primary) truncate">{{ item.label }}</div>
                      <div
                        class="text-xs text-(--el-text-color-secondary) leading-relaxed break-words whitespace-normal line-clamp-2"
                      >
                        {{ item.description }}
                      </div>
                    </div>
                  </template> </el-select-v2
                ><ContentDescription
                  v-if="selectedPet.emblem"
                  class="move-summary"
                  namespace="mark"
                  :content-id="selectedPet.emblem"
                  :fallback="contentDescription(selectedPet.emblem, ['mark', 'mark_ability', 'mark_emblem'])"
                />
              </div>
            </div>
            <div
              v-if="selectedPet.inheritedSkill && !selectedPet.skills.includes(selectedPet.inheritedSkill)"
              class="mb-3"
            >
              <el-tag closable type="info" data-team-field="inheritedSkill" @close="delete selectedPet.inheritedSkill">
                未装备的遗传技能 · {{ contentName(selectedPet.inheritedSkill, 'skill') }}
              </el-tag>
            </div>
            <section v-for="group in skillGroups" :key="group.name" class="mt-4">
              <h4 class="text-sm font-medium text-(--seer-gold) mb-2">{{ group.name }}</h4>
              <div class="move-grid">
                <div
                  v-for="slot in group.slots"
                  :key="slot.category + '-' + slot.index"
                  class="seer-bag-skill seer-loadout-card"
                  :class="{ critical: slot.category === 'climax' }"
                >
                  <div class="seer-loadout-caption mb-2 flex items-center gap-2 text-xs">
                    <span>{{
                      group.savedOrder
                        ? `技能槽 ${slot.position + 1}`
                        : `${skillCategoryLabel[slot.category]} ${slot.index + 1}`
                    }}</span>
                    <el-tag v-if="slot.id && slot.id === selectedPet.inheritedSkill" size="small">遗传</el-tag>
                    <el-tag v-if="slot.overflow" size="small" type="danger">超出槽位</el-tag>
                    <span v-else-if="slot.required">必选</span>
                  </div>
                  <div
                    v-if="slot.category === 'missing'"
                    :data-team-field="'skills.' + slot.position"
                    class="flex items-center gap-2"
                    data-testid="missing-skill-slot"
                  >
                    <el-text type="warning" class="break-all">缺失技能 · {{ slot.id }}</el-text>
                    <el-button link :aria-label="`移除缺失技能 ${slot.id}`" @click="removeMissingSkill(slot.position)"
                      >移除</el-button
                    >
                  </div>
                  <el-select-v2
                    v-bind="seerSelect"
                    v-else
                    :model-value="slot.id"
                    :aria-label="skillCategoryLabel[slot.category] + ' ' + (slot.index + 1)"
                    :data-testid="slot.category + '-skill-' + slot.index"
                    :data-team-field="slot.id && slot.id === selectedPet.inheritedSkill ? 'inheritedSkill' : undefined"
                    :options="skillOptions(slot.category === 'climax', slot.id)"
                    :disabled="
                      !slot.id &&
                      (selectedPet.skills.length >= maxEquippedSkills ||
                        !filteredSkills.some(skill => (skill.category === 'Climax') === (slot.category === 'climax')))
                    "
                    :placeholder="'选择' + skillCategoryLabel[slot.category]"
                    filterable
                    clearable
                    class="w-full"
                    :height="320"
                    :item-height="90"
                    @update:model-value="value => changeSkill(slot.position, value)"
                  >
                    <template #default="{ item }">
                      <div class="flex flex-col gap-1 py-2 leading-normal">
                        <div class="flex items-center gap-2">
                          <ElementIcon :element="item.element" :size="16" />
                          <strong>{{ item.label }}</strong>
                          <el-tag v-if="item.inherited" size="small" effect="plain">遗传</el-tag>
                          <span v-if="item.reason" class="text-xs">{{ item.reason }}</span>
                        </div>
                        <span class="text-xs"
                          >{{ item.category }} · 威力 {{ item.power }} · 怒气 {{ item.rage }} · 命中
                          {{ item.accuracy }}%</span
                        >
                        <ContentDescription
                          class="text-xs truncate"
                          namespace="skill"
                          :content-id="item.value"
                          :fallback="item.description"
                          :context="{ skill: gameDataStore.getSkill(item.value) }"
                        />
                      </div>
                    </template>
                  </el-select-v2>
                  <div v-if="slot.id && slot.skill" class="move-summary">
                    <div class="seer-move-metrics">
                      <ElementIcon :element="slot.skill.element" :size="18" />
                      <span
                        >威力 <b>{{ slot.skill.power }}</b></span
                      >
                      <span
                        >怒气 <b>{{ slot.skill.rage }}</b></span
                      >
                      <span
                        >命中 <b>{{ slot.skill.accuracy }}%</b></span
                      >
                    </div>
                    <ContentDescription
                      namespace="skill"
                      :content-id="slot.id"
                      :fallback="contentDescription(slot.id, 'skill')"
                      :context="{ skill: slot.skill }"
                    />
                  </div>
                </div>
              </div>
            </section>
          </el-card>

          <el-card shadow="never">
            <template #header>
              <div class="section-header">
                <h3 class="font-medium">能力值配置</h3>
                <div class="seer-training-budget" :class="{ exceeded: currentEVTotal > effortBudget }">
                  <span
                    >学习力 <b>{{ currentEVTotal }}</b> / {{ effortBudget }}</span
                  >
                  <progress
                    class="seer-progress"
                    :value="currentEVTotal"
                    :max="Math.max(1, effortBudget)"
                    aria-hidden="true"
                  ></progress>
                </div>
              </div>
            </template>
            <div class="space-y-3">
              <!-- 性格选择 -->
              <div>
                <label class="block text-xs font-medium text-(--el-text-color-regular) mb-1">性格</label>
                <el-select-v2
                  v-bind="seerSelect"
                  v-model="selectedPet.nature"
                  data-team-field="nature"
                  :options="natureSelectOptions"
                  placeholder="选择性格"
                  class="w-full"
                  style="width: 100%"
                  :height="300"
                  :item-height="100"
                >
                  <template #default="{ item }">
                    <div class="flex flex-col space-y-2 p-3 min-w-0">
                      <div class="text-sm font-medium text-(--el-text-color-primary) truncate">{{ item.label }}</div>
                      <div class="flex flex-wrap gap-1">
                        <el-tag
                          v-for="(value, stat) in item.effects"
                          :key="stat"
                          size="small"
                          :type="value > 1 ? 'success' : value < 1 ? 'danger' : 'info'"
                        >
                          {{ statChineseMap[stat as StatKey] }} {{ value }}x
                        </el-tag>
                      </div>
                    </div>
                  </template>
                </el-select-v2>
              </div>
              <div class="grid gap-2" aria-label="常用能力值与性格分配">
                <div v-for="group in trainingPresets" :key="group.label" class="training-group">
                  <span>{{ group.label }}</span>
                  <button
                    v-for="preset in group.options"
                    :key="preset.id"
                    class="seer-tab"
                    type="button"
                    :disabled="!preset.natureId"
                    :aria-pressed="preset.active"
                    :data-testid="'training-preset-' + preset.id"
                    @click="applyTrainingPreset(preset)"
                  >
                    {{ preset.label }} <small>{{ preset.natureId ? getNatureName(preset.natureId) : '不可用' }}</small>
                  </button>
                </div>
                <el-button
                  v-if="canUndoConfiguration && configurationUndo?.training"
                  link
                  type="primary"
                  @click="undoConfiguration"
                  >撤销培养</el-button
                >
              </div>
              <fieldset v-if="availableStages.length || selectedPet.enhancement" class="mt-3">
                <legend class="mb-1 text-xs font-medium text-(--el-text-color-regular)">神魔化</legend>
                <el-select
                  v-bind="seerSelect"
                  data-team-field="enhancement"
                  :model-value="selectedPet.enhancement"
                  aria-label="强化阶段"
                  placeholder="无"
                  clearable
                  @update:model-value="value => selectStage(value || '')"
                >
                  <el-option
                    v-if="selectedPet.enhancement && !availableStages.some(row => row.id === selectedPet?.enhancement)"
                    :value="selectedPet.enhancement"
                    disabled
                    :label="
                      getEnhancementName(selectedPet.enhancement) +
                      (enhancementPolicy?.mode !== 'active' ? '（本局不生效）' : '（当前不可用）')
                    "
                  />
                  <el-option-group
                    v-for="(stages, branch) in stagesByBranch"
                    :key="branch"
                    :label="branch === 'divine' ? '神化／圣化' : branch === 'demonic' ? '魔化／冥化' : String(branch)"
                  >
                    <el-option
                      v-for="stage in stages"
                      :key="stage.id"
                      :label="gameplayName('enhancement', stage.id, stage.name)"
                      :value="stage.id"
                    />
                  </el-option-group>
                </el-select>
                <span v-if="activeStage" class="ml-2 text-xs">
                  {{
                    statList
                      .filter(stat => activeStage!.bonus[stat])
                      .map(stat => statChineseMap[stat] + ' +' + activeStage!.bonus[stat])
                      .join('，')
                  }}
                </span>
              </fieldset>
              <div class="training-actions flex flex-wrap gap-2">
                <button class="seer-tab" type="button" @click="resetTraining">清空学习力</button>
                <button class="seer-tab seer-tab--gold" type="button" @click="maximizeIVs">资质拉满</button>
              </div>
              <div class="stat-grid seer-stat-grid seer-inset">
                <div class="stat-line stat-title">
                  <span>能力</span><span>种族</span><span>学习力</span><span>资质</span><span>最终值</span>
                </div>
                <div v-for="stat in statList" :key="stat" class="stat-card">
                  <div class="stat-line">
                    <b
                      :class="{
                        boost: (getNatureMultiplier(selectedPet.nature, stat) ?? 1) > 1,
                        drop: (getNatureMultiplier(selectedPet.nature, stat) ?? 1) < 1,
                      }"
                      >{{ statChineseMap[stat] }}</b
                    >
                    <span>{{ currentSpecies?.baseStats[stat] ?? '—' }}</span>
                    <div class="effort">
                      <el-slider
                        class="seer-slider"
                        tooltip-class="seer-popper-tip"
                        :model-value="selectedPet.evs[stat]"
                        :aria-label="statChineseMap[stat] + '学习力'"
                        :min="0"
                        :max="Math.max(effortMax, selectedPet.evs[stat])"
                        :step="effortStep"
                        @update:model-value="
                          value => {
                            if (typeof value === 'number') handleEVUpdate(stat, value)
                          }
                        "
                      />
                      <el-input-number
                        :controls="false"
                        size="small"
                        :aria-label="statChineseMap[stat] + '学习力数值'"
                        :model-value="selectedPet.evs[stat]"
                        :min="0"
                        :max="effortMax"
                        :step="effortStep"
                        @update:model-value="
                          value => {
                            if (value != null) handleEVUpdate(stat, value)
                          }
                        "
                      />
                    </div>
                    <el-input-number
                      :controls="false"
                      size="small"
                      :aria-label="statChineseMap[stat] + '个体值'"
                      :data-team-field="'ivs.' + stat"
                      :model-value="displayedIVs![stat]"
                      :value-on-clear="displayedIVs![stat]"
                      :precision="0"
                      :min="0"
                      :max="Math.max(displayedIVs![stat], individualMax)"
                      @update:model-value="
                        value => {
                          if (value != null) editIndividualValue(stat, value)
                        }
                      "
                    />
                    <div>
                      <output :aria-label="statChineseMap[stat] + '最终值'">{{
                        computedStats[stat]?.total ?? '—'
                      }}</output>
                      <small
                        v-if="statDelta(stat)"
                        class="change"
                        :class="statDelta(stat) > 0 ? 'boost' : 'drop'"
                        title="相对本次选中时"
                        >{{ statDelta(stat) > 0 ? '+' : '' }}{{ statDelta(stat) }}</small
                      >
                    </div>
                  </div>
                  <details v-if="computedStats[stat]?.steps" class="mb-2 text-xs">
                    <summary :aria-label="statChineseMap[stat] + '计算明细'">计算明细</summary>
                    <div>
                      学习力折算 ⌊{{ selectedPet.evs[stat] }} ÷ {{ effortStep }}⌋ =
                      {{ computedStats[stat]!.steps!.effort }}
                    </div>
                    <div>
                      等级折算 ⌊(2 × {{ currentSpecies?.baseStats[stat] }} + {{ displayedIVs![stat] }} +
                      {{ computedStats[stat]!.steps!.effort }}) × {{ selectedPet.level }} ÷ 100⌋ =
                      {{ computedStats[stat]!.steps!.scaled }}
                    </div>
                    <div>
                      性格 ({{ computedStats[stat]!.steps!.scaled }} + {{ computedStats[stat]!.steps!.levelBonus }}) ×
                      {{ computedStats[stat]!.steps!.natureMultiplier }} =
                      {{ statFormat.format(computedStats[stat]!.steps!.afterNature) }}
                    </div>
                    <div>阶段加成 +{{ computedStats[stat]!.steps!.stageBonus }}</div>
                  </details>
                </div>
              </div>
            </div>
          </el-card>
        </div>
      </div>

      <el-card v-else class="configuration" :inert="environmentBusy" shadow="never">
        <el-empty :description="currentTeam.length ? '请选择精灵' : '队伍为空'">
          <template v-if="!currentTeam.length" #default>
            <el-button type="primary" :icon="Plus" @click="addNewPet()">添加新精灵</el-button>
            <el-button v-if="delegate.storageRoute" :tag="RouterLink" :to="delegate.storageRoute" :icon="Box"
              >前往仓库</el-button
            >
          </template>
        </el-empty>
      </el-card>
    </main>

    <SeerDialog
      v-if="speciesCandidate"
      title="更换种族"
      style="--seer-dialog-width: 38rem"
      @close="speciesChoice = undefined"
    >
      <el-table v-if="speciesCandidate && selectedPet" :data="speciesChanges" max-height="50vh" size="small">
        <el-table-column prop="label" label="项目" width="76" />
        <el-table-column prop="before" label="当前" />
        <el-table-column prop="after" label="更换后" />
      </el-table>
      <template #footer>
        <button type="button" class="seer-btn seer-btn--reflect" @click="speciesChoice = undefined">取消</button>
        <button type="button" class="seer-btn seer-btn--gold" @click="applySpeciesChange">确认更换种族</button>
      </template>
    </SeerDialog>
    <!-- 帮助对话框 -->
    <SeerDialog v-if="showHelp" title="使用帮助" @close="showHelp = false">
      <div class="space-y-4 text-sm text-(--el-text-color-regular)">
        <div>
          <h4 class="font-medium text-(--seer-gold) mb-2">队伍操作</h4>
          <ul class="space-y-1 list-disc list-inside">
            <li>拖拽左侧列表中的精灵可以调整出战顺序。</li>
            <li>点击“添加精灵”按钮可以向当前队伍中添加新的精灵。</li>
            <li v-if="delegate.storageRoute">从队伍移出后，这只精灵仍保存在仓库中。</li>
          </ul>
        </div>
        <div>
          <h4 class="font-medium text-(--seer-gold) mb-2">配置精灵</h4>
          <ul class="space-y-1 list-disc list-inside">
            <li>在右侧配置区域，可以修改精灵的名称、种族、等级、性别等基础信息。</li>
            <li>通过滑块和输入框精确调整精灵的能力值（学习力、个体值）。</li>
            <li>为精灵选择合适的技能，包括普通技能和必杀技能。</li>
          </ul>
        </div>
        <div>
          <h4 class="font-medium text-(--seer-gold) mb-2">数据管理</h4>
          <ul class="space-y-1 list-disc list-inside">
            <li v-if="delegate.storageRoute">多个队伍共用一只时，保存可以修改原只，也可以复制一只给本队。</li>
            <li>使用“导出”和“导入”功能，可以方便地备份和分享你的队伍配置。</li>
          </ul>
        </div>
      </div>
    </SeerDialog>
  </div>
</template>

<style scoped>
.team-editor {
  background: repeating-linear-gradient(transparent 0 9px, #30dafa0d 9px 10px), var(--seer-ink);
  color: var(--el-text-color-primary);
  font-variant-numeric: tabular-nums;
  --el-card-padding: 14px;
  --panel-line: var(--el-border-color-light);
  --accent: var(--el-color-primary);
  container-type: inline-size;
}
.editor-header {
  background: var(--el-bg-color);
  border-bottom: 1px solid var(--panel-line);
}
.head-inner,
.check-line,
.workbench {
  max-width: 1720px;
  margin: auto;
  padding-inline: clamp(12px, 1.6vw, 28px);
}
.head-inner,
.section-header,
.editor-nav {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.head-inner {
  min-height: 64px;
  padding-block: 10px;
}
.head-inner h1 {
  font: 21px/1.25 var(--seer-title);
  color: var(--seer-light);
  margin-right: 10px;
}
.check-line {
  padding-top: 10px;
}
.valid :deep(.el-alert--success) {
  background: transparent;
  padding: 0;
}
.valid :deep(.el-alert__title) {
  font-size: 12px;
}
@container (min-width:1101px) {
  .valid {
    height: 0;
    position: relative;
    top: -42px;
    display: flex;
    justify-content: flex-end;
    pointer-events: none;
    padding: 0 clamp(200px, calc(50vw - 580px), 320px) 0 0;
  }
  .valid :deep(.el-alert) {
    width: max-content;
  }
  .workbench .library {
    height: clamp(575px, calc(100dvh - 158px), 1000px);
  }
}
.check-line :deep(.el-alert) {
  padding: 6px 12px;
}
.workbench {
  display: grid;
  grid-template-columns: 246px minmax(265px, 21%) minmax(0, 1fr);
  grid-template-rows: auto 1fr;
  grid-template-areas: 'roster library nav' 'roster library detail';
  gap: 12px 14px;
  align-items: start;
  padding-block: 12px 24px;
}
.roster {
  grid-area: roster;
  min-width: 0;
  position: sticky;
  top: 12px;
}
.library {
  grid-area: library;
  position: sticky;
  top: 12px;
  height: clamp(575px, calc(100dvh - 200px), 1000px);
}
.editor-nav {
  grid-area: nav;
  gap: 8px;
}
.editor-nav .el-button {
  padding: 6px;
  margin: 0;
}
.browse-toggle {
  display: none;
}
.configuration {
  grid-area: detail;
  min-width: 0;
  container-type: inline-size;
}
.build-sections {
  display: grid;
  gap: 12px;
  grid-template-columns: minmax(0, 1fr);
}
.training-group {
  display: grid;
  grid-template-columns: auto repeat(2, minmax(0, 1fr));
  gap: 8px;
  align-items: center;
  font-size: 13px;
}
.training-group button {
  flex-direction: column;
  gap: 3px;
  padding-inline: 3px;
}
.training-group small {
  display: block;
}
.workbench :deep(.el-card) {
  background: linear-gradient(#132d43, #061426 48px);
  border-radius: 7px;
  border-color: var(--panel-line);
  --el-card-padding: 14px;
}
.workbench :deep(.el-card__header) {
  padding: 11px 14px;
  font-size: 15px;
}
.workbench :deep(.el-card__header h3),
.roster h2 {
  font: 17px/1.25 var(--seer-title);
  color: var(--seer-light);
}
.section-header {
  justify-content: space-between;
  gap: 6px;
}
.basic-dimensions,
.move-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.basic-dimensions {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}
.configuration :deep(.el-form-item) {
  margin-bottom: 10px;
  min-width: 0;
}
.configuration :deep(.el-form-item__label) {
  margin-bottom: 4px;
  font-size: 12px;
}
.configuration :deep(.el-input-number.is-controls-right .el-input__wrapper) {
  padding: 0 30px 0 6px;
}
.move-summary {
  display: block;
  line-height: 1.6;
  color: var(--el-text-color-regular);
  font-size: 12px;
  margin-top: 6px;
  overflow-wrap: anywhere;
}
.members {
  display: grid;
  gap: 6px;
  max-height: calc(100dvh - 400px);
  min-height: 65px;
  overflow: auto;
  scrollbar-width: thin;
}
.team-member {
  padding: 9px 6px;
  border: 1px solid transparent;
  border-radius: 8px;
  min-width: 0;
  cursor: pointer;
}
.team-member:hover {
  background: var(--el-fill-color-light);
}
.team-member.is-selected {
  border-color: var(--accent);
  background: var(--el-color-primary-light-9);
}
.team-member .el-button {
  margin: 0;
  padding: 4px;
}
.team-member > div {
  column-gap: 4px;
}
.team-member > div > * {
  margin-inline: 0;
}
.member-meta,
.member-error {
  display: block;
  font-size: 11px;
  color: var(--el-text-color-regular);
}
.member-meta {
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.member-meta span,
.boost {
  color: var(--accent);
}
.member-error,
.drop {
  color: var(--el-color-danger);
}
.stat-line {
  display: grid;
  grid-template-columns: 44px 46px minmax(80px, 1fr) 60px 55px;
  gap: 8px;
  align-items: center;
  text-align: center;
  font-size: 13px;
  min-height: 44px;
}
.stat-title {
  color: var(--el-text-color-regular);
  font-size: 12px;
}
.stat-card {
  padding: 1px 8px 0;
  border-top: 1px solid #193e51;
}
.stat-title {
  padding-inline: 8px;
}
.stat-card details {
  margin: 0 0 6px 6px;
  color: var(--el-text-color-regular);
}
.stat-card summary {
  cursor: pointer;
  width: max-content;
}
.change {
  display: block;
  font-variant-numeric: tabular-nums;
  line-height: 1.1;
  font-size: 11px;
}
.stat-line output {
  font: 20px/1.1 var(--seer-number);
  color: var(--seer-gold);
}
.stat-card .boost {
  color: var(--seer-green);
}
.stat-card .drop {
  color: var(--seer-red);
}
.stat-line .el-input-number {
  width: 100%;
}
.effort {
  display: grid;
  grid-template-columns: minmax(40px, 1fr) 54px;
  align-items: center;
  gap: 15px;
  padding-left: 8px;
}

.workbench.compact {
  grid-template-columns: 246px minmax(0, 1fr);
  grid-template-areas: 'roster nav' 'roster detail';
  padding-block: 0;
}
.compact .roster {
  position: static;
}
@container (min-width:775px) {
  .build-sections {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.06fr);
    align-items: start;
  }
  .build-sections > :not(.el-card),
  .build-sections > .el-card:first-of-type {
    grid-column: 1/-1;
  }
  .build-sections > .el-card:nth-last-child(3) {
    grid-column: 1/-1;
  }
  .build-sections .move-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
@container (max-width:1100px) {
  .workbench:not(.compact) {
    grid-template-columns: 235px minmax(0, 1fr);
    grid-template-areas: 'roster nav' 'roster detail';
  }
  .browse-toggle {
    display: block;
  }
  .library {
    display: none;
    grid-area: detail;
    height: clamp(580px, calc(100dvh - 195px), 820px);
    position: static;
  }
  .browse-mode .library {
    display: flex;
  }
  .browse-mode .configuration {
    display: none;
  }
}
@container (max-width:780px) {
  .head-inner {
    gap: 6px;
  }
  .head-inner :deep(.switcher) {
    order: 3;
    flex: 1 1 100%;
  }
  .head-inner :deep(.switcher .el-select) {
    flex: 1;
  }
  .head-inner h1 {
    font-size: 17px;
  }
  .workbench,
  .workbench.compact {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: 'roster' 'nav' 'detail';
    gap: 8px;
  }
  .roster {
    position: static;
  }
  .roster :deep(.el-card__header) {
    padding: 8px 10px;
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }
  .roster :deep(.environment-field) {
    margin: 0;
    min-width: 0;
    flex: 1 1 210px;
    flex-wrap: nowrap;
  }
  .roster :deep(.el-card__body) {
    padding: 8px;
  }
  .roster :deep(.el-switch) {
    margin-left: auto;
  }
  .members {
    display: flex;
    overflow: auto;
    max-height: none;
    gap: 4px;
    scroll-snap-type: x proximity;
    touch-action: pan-x pan-y;
  }
  .team-member {
    flex: none;
    width: 124px;
    padding: 6px 4px;
    scroll-snap-align: start;
  }
  .team-member .member-tool,
  .team-member .member-element {
    display: none;
  }
  .team-member > div {
    gap: 4px;
  }
  .team-member > div > div {
    margin: 0;
  }
  .members {
    min-height: 56px;
  }
  .team-member .member-meta span {
    display: none;
  }
  .valid :deep(.el-alert) {
    height: 22px;
  }
  .head-inner {
    padding-block: 4px;
  }
  .check-line {
    padding-top: 5px;
  }
  .check-line :deep(.el-alert--success) {
    padding-block: 2px;
  }
  .team-member .member-meta {
    font-size: 10px;
  }
  .team-member :deep(.pet-icon) {
    width: 32px;
    height: 36px;
  }
  .editor-nav {
    gap: 12px;
    font-size: 14px;
    position: sticky;
    top: 0;
    z-index: 5;
    background: var(--el-bg-color-page);
  }
  .roster .section-header {
    flex: 1 1 auto;
  }
}
@container (max-width:490px) {
  .basic-dimensions {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .move-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .stat-line {
    grid-template-columns: 32px 32px minmax(62px, 1fr) 46px 39px;
    gap: 4px;
  }
  .effort {
    grid-template-columns: minmax(28px, 1fr) 42px;
    gap: 7px;
    padding-left: 3px;
  }
  .stat-line output {
    font-size: 16px;
  }
  .stat-line :deep(.el-input__wrapper) {
    padding: 0 3px;
  }
  .configuration :deep(.el-card__body) {
    padding: 10px;
  }
}
@container (max-width: 375px) {
  .stat-line {
    grid-template-columns: 30px 29px minmax(50px, 1fr) 41px 36px;
  }
  .effort {
    grid-template-columns: minmax(0, 1fr);
    gap: 0;
    padding: 2px 4px;
  }
  .effort :deep(.el-slider) {
    height: 28px;
  }
  .effort :deep(.el-input-number) {
    width: 100%;
  }
  .stat-card {
    padding-inline: 3px;
  }
  .stat-title {
    padding-inline: 3px;
  }
}
.validation-issue {
  white-space: normal;
  height: auto;
  text-align: start;
}
.team-action-bar {
  max-width: 100%;
  min-width: 0;
}
.editor-nav {
  position: sticky;
  top: 0;
  background: var(--el-bg-color-page);
  z-index: 6;
  padding-block: 3px;
}
.editor-nav:has(.team-save-impact) .team-action-bar {
  flex: 1 1 100%;
}
.editor-nav .team-actions {
  justify-content: flex-end;
}
.configuration :deep(:is(input, button, select, summary, [tabindex])) {
  scroll-margin-block: 120px 36px;
}
@container (max-width:780px) {
  .editor-nav {
    column-gap: 10px;
    row-gap: 2px;
  }
  .editor-nav .team-actions :deep(.el-button) {
    padding-inline: 8px;
  }
}
.team-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 4px;
}
.team-actions :deep(.el-button) {
  margin: 0;
}
.team-save-impact {
  font-size: 0.8rem;
  margin-bottom: 0.4rem;
  color: var(--el-text-color-regular);
  max-height: 3.5rem;
  overflow: auto;
  overflow-wrap: anywhere;
}
</style>

<script setup lang="ts">
import SeerDialog from '@/components/SeerDialog.vue'
import { seerSelect } from '@/components/seerSelect'
import { effectiveElements } from '@arcadia-eternity/const'
import { gameplayName } from '@/i18n/environment'
import type { TeamEditorDelegate } from './delegate'
import { ref, computed, watch, nextTick } from 'vue'
import { useDebounceFn } from '@vueuse/core'
import { useGameDataStore } from '@/stores/gameData'
import { useValidationStore } from '@/stores/validation'

import { resolveLearnset, isEligible } from '@arcadia-eternity/content-sdk/environment-rules'
import { type PetSchemaType } from '@arcadia-eternity/schema'
import { useTranslation } from 'i18next-vue'
import {
  canUseEnhancementStage,
  Gender,
  trainingLimits,
  individualValueSpread,
  scaledIndividualValues,
  resolveEnvironmentMechanics,
  maxEquippedSkills,
} from '@arcadia-eternity/const'
import { Sortable } from 'sortablejs-vue3'
import UnresolvedSpecies from './UnresolvedSpecies.vue'
import BuildRecommendations from './BuildRecommendations.vue'
import PetIcon from '@/components/PetIcon.vue'
import GenderIcon from '@/components/GenderIcon.vue'
import { genderNames } from '@/utils/genderLabels'
import ElementIcon from '@/components/battle/ElementIcon.vue'
import { allowsTeamContent, startingSkills } from './createTeamPet'
import {
  buildDifferences,
  buildStatSteps,
  statNames as statChineseMap,
  statList,
  type StatKey,
} from '@/utils/teamBuildComparison'
import { clone } from 'jsondiffpatch'
import { canonical } from '@arcadia-eternity/local-profile'
import { RouterLink } from 'vue-router'
import ContentDescription from '@/components/ContentDescription'
import {
  ArrowLeft,
  ArrowRight,
  MoreFilled,
  Box,
  Delete,
  InfoFilled,
  Plus,
  StarFilled,
  Top,
} from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { useMobile } from '@/composition/useMobile'
import SkinPicker from './SkinPicker.vue'
import SpeciesLibrary from './SpeciesLibrary.vue'
import { findMissingTeamContent, teamSkillGroups } from '@/utils/teamContent'

const { i18next } = useTranslation()

const props = defineProps<{ delegate: TeamEditorDelegate; compact?: boolean; environmentBusy?: boolean }>()
const delegate = props.delegate
const gameDataStore = useGameDataStore()
const validationStore = useValidationStore()
const importTeamConfig = () => delegate.importTeam?.()

// 移动端检测
const { isMobile } = useMobile()

// 响应式状态
const selectedPetId = ref<string | null>(delegate.team.value[0]?.id ?? null)
const section = ref<'build' | 'library' | 'skin'>('build')
const invalidMembers = computed(() => new Set(teamValidationResult.value.errors.map(issue => issue.objectId)))
const memberIndex = computed(() => currentTeam.value.findIndex(row => row.id === selectedPetId.value))
function selectMember(id: string) {
  selectedPetId.value = id
  if (section.value === 'library') section.value = 'build'
}
function moveMember(delta: number) {
  handleDragEnd({ oldIndex: memberIndex.value, newIndex: memberIndex.value + delta })
}
function selectAppearance(id?: string) {
  const pet = selectedPet.value
  if (!pet) return
  if (id) pet.skinId = id
  else delete pet.skinId
}
function contentDescription(id: string, ns: string | string[]) {
  return i18next.t(id + '.description', { ns, nsSeparator: false, defaultValue: '' })
}
const showValidationDetails = ref(false) // 控制验证详情显示
const showHelp = ref(false) // 控制帮助对话框显示

// 排序锁状态 - PC端默认关闭，移动端默认开启
const sortLocked = ref(isMobile.value)

const drag = ref(false)

void validationStore.initialize()

const onStart = () => {
  drag.value = true
}

const handleDragEnd = (event: { oldIndex: number | undefined; newIndex: number | undefined }) => {
  nextTick(() => {
    drag.value = false
  })

  // sortablejs-vue3 使用 oldIndex 和 newIndex 来处理重排序
  if (event.oldIndex !== undefined && event.newIndex !== undefined && event.oldIndex !== event.newIndex) {
    try {
      const newOrder = [...currentTeam.value]
      const movedPet = newOrder.splice(event.oldIndex, 1)[0]
      newOrder.splice(event.newIndex, 0, movedPet)

      // 更新 Pinia 存储
      currentTeam.value = newOrder

      // 自动保存机制
      delegate.persist()

      // 视觉反馈
      console.log('队伍顺序已自动保存')
    } catch (error) {
      console.error('拖拽操作保存失败:', error)
      console.error('队伍顺序保存失败，请手动保存')
    }
  }
}

const isInitialized = computed(() => gameDataStore.loaded && delegate.ready.value)

// 计算属性
const currentTeam = computed<PetSchemaType[]>({
  get: () => delegate.team.value,
  set: newOrder => {
    delegate.team.value = newOrder
  },
})

const currentTeamName = computed(() => {
  return delegate.name.value
})

// 响应式的验证结果
interface ValidationError {
  type: string
  code: string
  message: string
  objectId?: string
  field?: string
  objectType?: string
  context?: Record<string, unknown>
}

type ValidationResult = {
  isValid: boolean
  errors: ValidationError[]
  warnings: ValidationError[]
}

const isValidating = computed(() => !gameDataStore.loaded || !validationStore.isInitialized)
const teamValidationResult = computed<ValidationResult>(() =>
  isValidating.value ? { isValid: false, errors: [], warnings: [] } : validationStore.validateTeam(currentTeam.value),
)

const selectedPet = computed<PetSchemaType | null>(() => {
  return currentTeam.value.find(p => p.id === selectedPetId.value) || null
})
watch(
  () => currentTeam.value.map(pet => pet.id),
  ids => {
    if (!selectedPetId.value || !ids.includes(selectedPetId.value)) selectedPetId.value = ids[0] ?? null
  },
)
function applyPetBuild(pet: PetSchemaType) {
  if (pet.id !== selectedPetId.value) return
  currentTeam.value = currentTeam.value.map(member => (member.id === pet.id ? pet : member))
}
const selectedMissingContent = computed(() =>
  selectedPet.value && gameDataStore.loaded
    ? findMissingTeamContent([selectedPet.value], gameDataStore, enhancementPolicy.value?.mode === 'active')
    : [],
)
const otherMissingContent = computed(() =>
  selectedMissingContent.value.filter(
    item =>
      item.kind !== 'skill' && !(item.kind === 'inheritedSkill' && selectedPet.value?.skills.includes(item.contentId)),
  ),
)
const removeMissingSkill = (index: number) => {
  if (!selectedPet.value || gameDataStore.getSkill(selectedPet.value.skills[index])) return
  const [removed] = selectedPet.value.skills.splice(index, 1)
  if (selectedPet.value.inheritedSkill === removed && !selectedPet.value.skills.includes(removed))
    delete selectedPet.value.inheritedSkill
  debouncedSave()
}

const currentSpecies = computed(() => {
  return gameDataStore.speciesList.find(v => v.id === selectedPet.value?.species || '')
})

const filteredAbility = computed(() => {
  if (!currentSpecies.value) return []

  return currentSpecies.value.ability
    .map(ability => gameDataStore.marksList.find(m => m.id === ability))
    .filter(Boolean)
})

const filteredElblem = computed(() => {
  if (!currentSpecies.value) return []

  return currentSpecies.value.emblem.map(elblem => gameDataStore.marksList.find(m => m.id === elblem)).filter(Boolean)
})

// 额外技能状态
const learning = computed(() =>
  currentSpecies.value && selectedPet.value
    ? resolveLearnset(gameDataStore.rules, currentSpecies.value, selectedPet.value.level)
    : undefined,
)
const filteredSkills = computed(() => {
  const sources = learning.value
  if (!sources) return []
  const ids = new Set([...sources.normal, ...sources.inherited, ...(selectedPet.value?.skills ?? [])])
  return [...ids].map(id => gameDataStore.getSkill(id)).filter(skill => skill !== undefined)
})
function requiresInheritance(id: string) {
  return !!learning.value?.inherited.has(id) && !learning.value.normal.has(id)
}

// 获取性格中文名称
const getEnhancementName = (id: string) => gameplayName('enhancement', id, gameDataStore.getEnhancement(id)?.name)
const getNatureName = (id: string) => gameplayName('nature', id, gameDataStore.getNature(id)?.name)

const skillSlots = computed(() => gameDataStore.rules?.mechanics?.skillSlots)
// Namespaced server content may not include a browser translation catalog.
const contentName = (id: string, ns: string | string[]) =>
  i18next.t(`${id}.name`, { ns, nsSeparator: false, defaultValue: id })

// 新的下拉框选项计算属性
function teamElements(id: string) {
  const species = gameDataStore.getSpecies(id)
  return species ? effectiveElements(species, gameDataStore.rules?.mechanics?.dualElements) : []
}
const speciesOptions = computed(() => {
  const options = gameDataStore.teamSpeciesList.map(species => ({
    value: species.id,
    disabled: !allowsTeamContent(gameDataStore.rules, 'species', species.id),
    id: species.id,
    presentation: species.presentation,
    label: contentName(species.id, 'species'),
    num: species.num,
    elements: effectiveElements(species, gameDataStore.rules?.mechanics?.dualElements),
  }))
  options.sort((a, b) => a.num - b.num)
  const id = selectedPet.value?.species
  return id && !gameDataStore.getSpecies(id)
    ? [{ value: id, label: `缺失精灵：${id}`, num: undefined, elements: [], disabled: true }, ...options]
    : options
})

// 存储当前种族允许的性别
const allowedGendersForCurrentSpecies = ref<string[]>(['Male', 'Female', 'NoGender'])

// 监听选中精灵的种族变化，更新允许的性别
watch(
  () => selectedPet.value?.species,
  async newSpecies => {
    if (!newSpecies) {
      allowedGendersForCurrentSpecies.value = ['Male', 'Female', 'NoGender']
      return
    }

    try {
      // 并行加载性别限制和额外技能
      const allowedGenders = await validationStore.getAllowedGendersForSpecies(newSpecies)

      allowedGendersForCurrentSpecies.value = allowedGenders

      // Viewing a draft or changing environments never rewrites saved attributes.
    } catch (error) {
      console.warn('获取性别限制失败:', error)
      allowedGendersForCurrentSpecies.value = ['Male', 'Female', 'NoGender']
    }
  },
  { immediate: true },
)

const genderOptions = computed(() => {
  // 只返回允许的性别选项
  return Object.values(Gender)
    .filter(gender => allowedGendersForCurrentSpecies.value.includes(gender))
    .map(gender => ({
      value: gender,
      label: genderNames[gender as Gender],
    }))
})

const abilitySelectOptions = computed(() => {
  if (!selectedPet.value) return []
  const currentAblity = selectedPet.value.ability
  const options = filteredAbility.value
    .filter(ability => !!ability)
    .map(ability => ({
      value: ability.id,
      label: contentName(ability.id, ['mark', 'mark_ability', 'mark_emblem', 'mark_global']),
      description: i18next.t(`${ability.id}.description`, {
        ns: ['mark', 'mark_ability', 'mark_emblem', 'mark_global'],
      }),
      disabled: currentAblity === ability.id || !allowsTeamContent(gameDataStore.rules, 'marks', ability.id),
    }))
  return currentAblity && !gameDataStore.getMark(currentAblity)
    ? [
        { value: currentAblity, label: `缺失特性：${currentAblity}`, description: '原始配置已保留', disabled: true },
        ...options,
      ]
    : options
})

const emblemSelectOptions = computed(() => {
  if (!selectedPet.value) return []
  const currentElblem = selectedPet.value.emblem
  const options = filteredElblem.value
    .filter(elblem => !!elblem)
    .map(elblem => ({
      value: elblem.id,
      label: contentName(elblem.id, ['mark', 'mark_ability', 'mark_emblem', 'mark_global']),
      description: i18next.t(`${elblem.id}.description`, {
        ns: ['mark', 'mark_ability', 'mark_emblem', 'mark_global'],
      }),
      disabled: currentElblem === elblem.id || !allowsTeamContent(gameDataStore.rules, 'marks', elblem.id),
    }))
  return currentElblem && !gameDataStore.getMark(currentElblem)
    ? [
        { value: currentElblem, label: `缺失纹章：${currentElblem}`, description: '原始配置已保留', disabled: true },
        ...options,
      ]
    : options
})

const enhancementPolicy = computed(() => gameDataStore.rules?.mechanics?.enhancement)
const availableStages = computed(() => {
  const pet = selectedPet.value
  const species = currentSpecies.value
  if (!pet || !species) return []
  return gameDataStore.enhancements.filter(stage =>
    canUseEnhancementStage(enhancementPolicy.value, species, pet.level, stage),
  )
})
const stagesByBranch = computed(() => {
  const groups = Object.create(null) as Record<string, typeof availableStages.value>
  for (const stage of availableStages.value) (groups[stage.branch] ??= []).push(stage)
  return groups
})
const activeStage = computed(() => availableStages.value.find(stage => stage.id === selectedPet.value?.enhancement))
function selectStage(id: string) {
  if (!selectedPet.value) return
  if (!id) delete selectedPet.value.enhancement
  else if (availableStages.value.some(stage => stage.id === id)) selectedPet.value.enhancement = id
}

const natureSelectOptions = computed(() => {
  const preferredNatures = ['Adamant', 'Jolly', 'Modest', 'Timid', 'Bold', 'Calm', 'Impish', 'Careful']
  const choices = gameDataStore.natures
    .filter(
      nature =>
        nature.generation === 1 ||
        (currentSpecies.value &&
          isEligible(currentSpecies.value, gameDataStore.rules?.mechanics?.secondGenerationNatures)),
    )
    .sort((left, right) => {
      const leftIndex = preferredNatures.indexOf(left.id)
      const rightIndex = preferredNatures.indexOf(right.id)
      return (
        (leftIndex < 0 ? Number.MAX_SAFE_INTEGER : leftIndex) - (rightIndex < 0 ? Number.MAX_SAFE_INTEGER : rightIndex)
      )
    })
    .map(nature => ({
      value: nature.id,
      label: (nature.generation === 2 ? '二代 · ' : '') + getNatureName(nature.id),
      effects: nature.multipliers,
      disabled: false,
    }))
  const id = selectedPet.value?.nature
  if (id && !choices.some(option => option.value === id))
    return [
      {
        value: id,
        label: getNatureName(id) + '（当前不可用）',
        effects: gameDataStore.getNature(id)?.multipliers,
        disabled: true,
      },
      ...choices,
    ]
  return choices
})

const skillGroups = computed(() =>
  teamSkillGroups(selectedPet.value?.skills ?? [], skillSlots.value, gameDataStore.getSkill).map(group => ({
    ...group,
    slots: group.slots.map(slot => ({ ...slot, skill: slot.id ? gameDataStore.getSkill(slot.id) : undefined })),
  })),
)
const skillCategoryLabel = { normal: '普通技能', climax: '必杀技能', missing: '技能槽' }
function inheritedInOtherSlot(slot: string) {
  const pet = selectedPet.value
  return pet?.skills.some(
    id => id !== slot && (requiresInheritance(id) || (id === pet.inheritedSkill && !learning.value?.normal.has(id))),
  )
}
function skillOptions(climax: boolean, slot: string) {
  const equipped = selectedPet.value?.skills ?? []
  const occupied = inheritedInOtherSlot(slot)
  return filteredSkills.value
    .filter(skill => (skill.category === 'Climax') === climax)
    .map(skill => {
      const inherited = requiresInheritance(skill.id)
      let reason = ''
      if (
        !allowsTeamContent(gameDataStore.rules, 'skills', skill.id) ||
        (!inherited && !learning.value?.normal.has(skill.id))
      )
        reason = '当前不可用'
      else if (slot !== skill.id && equipped.includes(skill.id)) reason = '已装备'
      else if (inherited && occupied) reason = '已装备其他遗传技能'
      return {
        value: skill.id,
        label: contentName(skill.id, 'skill'),
        inherited,
        reason,
        disabled: !!reason,
        description: i18next.t(skill.id + '.description', { ns: 'skill', nsSeparator: false }),
        element: skill.element,
        power: skill.power,
        category: i18next.t('category.' + skill.category, { ns: 'battle', defaultValue: skill.category }),
        rage: skill.rage,
        accuracy: skill.accuracy,
      }
    })
}

const teamCapacity = computed(() => validationStore.getRuleLimitations().teamSize.max)
const addNewPet = (species?: string) => {
  if (currentTeam.value.length >= teamCapacity.value) return
  const newPet = delegate.createPet(species)
  if (!newPet) return ElMessage.warning('当前环境没有可用的精灵或性格')
  currentTeam.value = [...currentTeam.value, newPet]
  selectedPetId.value = newPet.id
  if (!species || section.value !== 'library') section.value = 'build'
  delegate.persist()
}

// 删除精灵处理函数
const handleDeletePet = (petId: string) => {
  delegate.removePet(petId, () => {
    // 如果删除的是当前选中的精灵，选择队伍中的第一个精灵
    if (selectedPetId.value === petId) {
      const remainingTeam = currentTeam.value
      selectedPetId.value = remainingTeam.length > 0 ? remainingTeam[0].id : null
    }
  })
}

// 设置精灵为首发
const setAsStarter = (petId: string) => {
  const team = [...currentTeam.value]
  const petIndex = team.findIndex(pet => pet.id === petId)

  if (petIndex === 0) {
    // 已经是首发，不需要操作
    ElMessage.info('该精灵已经是首发位置')
    return
  }

  if (petIndex === -1) {
    ElMessage.error('未找到该精灵')
    return
  }

  // 将精灵移动到队伍首位
  const [pet] = team.splice(petIndex, 1)
  team.unshift(pet)

  // 更新队伍顺序
  currentTeam.value = team
  delegate.persist()

  ElMessage.success('已设置为首发精灵')
}

const saveCurrentTeam = async (scope: 'original' | 'copy' = 'copy') => {
  try {
    const position = currentTeam.value.findIndex(pet => pet.id === selectedPetId.value)
    if ((await delegate.save?.(scope)) === false) return
    if (position >= 0) selectedPetId.value = currentTeam.value[position]?.id ?? null
    if (delegate.saveLabel) return
    ElMessage.success(selectedMissingContent.value.length ? '队伍已保存，缺失内容的原始配置已保留' : '队伍保存成功')
  } catch {
    ElMessage.error('保存失败，请检查数据')
  }
}

const clearAllData = async () => {
  if (await delegate.clear?.()) selectedPetId.value = null
}

const getPetNameById = (petId: string) => {
  return currentTeam.value.find(pet => pet.id === petId)?.name
}

const formatErrorContext = (context: Record<string, unknown>) => {
  const parts = []
  if (context.minSize !== undefined) parts.push(`最少${context.minSize}只`)
  if (context.maxSize !== undefined) parts.push(`最多${context.maxSize}只`)
  if (context.currentSize !== undefined) parts.push(`当前${context.currentSize}只`)
  if (context.minLevel !== undefined) parts.push(`最低等级${context.minLevel}`)
  if (context.maxLevel !== undefined) parts.push(`最高等级${context.maxLevel}`)
  if (context.currentLevel !== undefined) parts.push(`当前等级${context.currentLevel}`)
  if (context.maxEV !== undefined) parts.push(`学习力上限${context.maxEV}`)
  if (context.currentEV !== undefined) parts.push(`当前学习力${context.currentEV}`)
  if (context.skillId !== undefined) parts.push(`技能${context.skillId}`)
  if (context.requiredLevel !== undefined) parts.push(`需要等级${context.requiredLevel}`)
  if (context.currentLevel !== undefined && context.requiredLevel !== undefined) {
    parts.push(`当前等级${context.currentLevel}`)
  }
  return parts.join(', ')
}

const editorRoot = ref<HTMLElement>()
watch(
  [memberIndex, selectedPetId],
  async () => {
    await nextTick()
    const list = editorRoot.value?.querySelector<HTMLElement>('.members')
    const card = list?.querySelector<HTMLElement>('[aria-current="true"]')
    if (!list || !card) return
    const item = card.getBoundingClientRect()
    const bounds = list.getBoundingClientRect()
    if (item.right > bounds.right) list.scrollLeft += item.right - bounds.right
    else if (item.left < bounds.left) list.scrollLeft -= bounds.left - item.left
    if (item.bottom > bounds.bottom) list.scrollTop += item.bottom - bounds.bottom
    else if (item.top < bounds.top) list.scrollTop -= bounds.top - item.top
  },
  { flush: 'post' },
)
const handleErrorClick = async (error: ValidationError) => {
  // 如果错误关联到特定精灵，选中该精灵
  if (error.objectId) {
    const pet = currentTeam.value.find(p => p.id === error.objectId)
    if (pet) {
      section.value = 'build'
      selectedPetId.value = pet.id
      await nextTick()
      if (error.field) {
        const target = editorRoot.value?.querySelector<HTMLElement>(`[data-team-field="${CSS.escape(error.field)}"]`)
        const control = target?.matches('input, select, button')
          ? target
          : target?.querySelector<HTMLElement>('input, select, button')
        control?.focus()
      }
    }
  }
}

const speciesChoice = ref<string>()
const configurationUndo = ref<{ before: PetSchemaType; after: string; training: boolean }>()
const canUndoConfiguration = computed(
  () => !!configurationUndo.value && canonical(selectedPet.value) === configurationUndo.value.after,
)
function applyConfiguration(candidate: PetSchemaType, training = false) {
  const pet = selectedPet.value
  if (!pet || candidate.id !== pet.id || candidate.species !== pet.species || canonical(candidate) === canonical(pet))
    return
  configurationUndo.value = { before: clone(pet) as PetSchemaType, after: canonical(candidate), training }
  applyPetBuild(candidate)
}
function undoConfiguration() {
  if (!canUndoConfiguration.value || !configurationUndo.value) return
  applyPetBuild(configurationUndo.value.before)
  configurationUndo.value = undefined
}
const speciesUndo = ref<{ before: PetSchemaType; after: PetSchemaType }>()
watch(
  [
    selectedPetId,
    () => gameDataStore.species,
    () => gameDataStore.rules,
    () => gameDataStore.environmentVersion,
    delegate.name,
  ],
  () => {
    speciesChoice.value = undefined
    speciesUndo.value = undefined
    configurationUndo.value = undefined
  },
  { flush: 'sync' },
)
function previewSpeciesChange(id: string) {
  speciesChoice.value = id !== selectedPet.value?.species ? id : undefined
}
const speciesCandidate = computed(() => {
  const current = selectedPet.value
  const species = speciesChoice.value && gameDataStore.getSpecies(speciesChoice.value)
  if (!current || !species || species.battleOnly || !allowsTeamContent(gameDataStore.rules, 'species', species.id))
    return
  const pet = clone(current) as PetSchemaType
  delete pet.skinId
  delete pet.inheritedSkill
  delete pet.enhancement
  pet.species = species.id
  pet.name = contentName(species.id, 'species')
  pet.skills = startingSkills(gameDataStore, species, pet.level)
  pet.evs = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }
  pet.ability = species.ability.find(id => allowsTeamContent(gameDataStore.rules, 'marks', id))
  pet.emblem = species.emblem.find(id => allowsTeamContent(gameDataStore.rules, 'marks', id))
  if (!pet.ability) delete pet.ability
  if (!pet.emblem) delete pet.emblem
  pet.gender =
    species.genderRatio === 'Fusion'
      ? Gender.Fusion
      : !species.genderRatio
        ? Gender.NoGender
        : species.genderRatio[0] > 0
          ? Gender.Female
          : Gender.Male
  pet.height = species.heightRange[1]
  pet.weight = species.weightRange[1]
  return pet
})
const formatBuildValue: Parameters<typeof buildDifferences>[2] = (key, id) => {
  if (id === '无') return id
  if (key === 'nature') return getNatureName(id)
  if (key === 'enhancement') return getEnhancementName(id)
  if (key === 'species') return contentName(id, 'species')
  if (key === 'skills' || key === 'inheritedSkill') return contentName(id, 'skill')
  if (key === 'ability' || key === 'emblem')
    return contentName(id, ['mark', 'mark_ability', 'mark_emblem', 'mark_global'])
  if (key === 'gender') return genderNames[id as Gender] ?? id
  return id
}
const speciesChanges = computed(() =>
  selectedPet.value && speciesCandidate.value
    ? buildDifferences(selectedPet.value, speciesCandidate.value, formatBuildValue)
    : [],
)
const canUndoSpecies = computed(
  () => !!speciesUndo.value && canonical(speciesUndo.value.after) === canonical(selectedPet.value),
)
function applySpeciesChange() {
  if (!selectedPet.value || !speciesCandidate.value) return
  speciesUndo.value = {
    before: clone(selectedPet.value) as PetSchemaType,
    after: structuredClone(speciesCandidate.value),
  }
  section.value = 'build'
  applyPetBuild(speciesCandidate.value)
  speciesChoice.value = undefined
}
function restoreSpecies() {
  if (!canUndoSpecies.value || !speciesUndo.value) return
  applyPetBuild(speciesUndo.value.before)
  speciesUndo.value = undefined
}

const currentEVTotal = computed(() => {
  if (!selectedPet.value) return 0
  return Object.values(selectedPet.value.evs).reduce((a, b) => a + b, 0)
})

const { effortTotal: effortBudget, effortStep } = trainingLimits
const effortMax = Math.floor(trainingLimits.effort / effortStep) * effortStep
const trainingPresets = computed(() => {
  const distributions: Array<{
    id: string
    label: string
    natureId: string
    evs: Record<StatKey, number>
  }> = [
    {
      id: 'physical-power',
      label: '物攻强攻',
      natureId: 'Adamant',
      evs: { hp: 4, atk: 252, def: 0, spa: 0, spd: 0, spe: 252 },
    },
    {
      id: 'physical-speed',
      label: '物攻高速',
      natureId: 'Jolly',
      evs: { hp: 4, atk: 252, def: 0, spa: 0, spd: 0, spe: 252 },
    },
    {
      id: 'special-power',
      label: '特攻强攻',
      natureId: 'Modest',
      evs: { hp: 4, atk: 0, def: 0, spa: 252, spd: 0, spe: 252 },
    },
    {
      id: 'special-speed',
      label: '特攻高速',
      natureId: 'Timid',
      evs: { hp: 4, atk: 0, def: 0, spa: 252, spd: 0, spe: 252 },
    },
    {
      id: 'physical-wall',
      label: '物防耐久',
      natureId: 'Bold',
      evs: { hp: 252, atk: 0, def: 252, spa: 0, spd: 4, spe: 0 },
    },
    {
      id: 'special-wall',
      label: '特防耐久',
      natureId: 'Calm',
      evs: { hp: 252, atk: 0, def: 4, spa: 0, spd: 252, spe: 0 },
    },
  ]
  const options = distributions.map(preset => ({
    ...preset,
    active:
      selectedPet.value?.nature === preset.natureId &&
      statList.every(stat => selectedPet.value?.evs[stat] === preset.evs[stat]),
    natureId: natureSelectOptions.value.some(option => !option.disabled && option.value === preset.natureId)
      ? preset.natureId
      : '',
  }))
  return ['物攻', '特攻', '耐久'].map((label, index) => ({ label, options: options.slice(index * 2, index * 2 + 2) }))
})
function applyTrainingPreset(preset: (typeof trainingPresets.value)[number]['options'][number]) {
  if (!selectedPet.value || !preset.natureId) return
  applyConfiguration({ ...selectedPet.value, evs: { ...preset.evs }, nature: preset.natureId }, true)
}
function resetTraining() {
  if (selectedPet.value) for (const stat of statList) selectedPet.value.evs[stat] = 0
}
function maximizeIVs() {
  for (const stat of statList) editIndividualValue(stat, individualMax.value)
}
const handleEVUpdate = (stat: StatKey, value: number) => {
  if (!selectedPet.value) return

  const currentStatEV = selectedPet.value.evs[stat]
  const otherEVSum = currentEVTotal.value - currentStatEV
  let maxAllowed = Math.max(0, Math.min(effortMax, effortBudget - otherEVSum))

  maxAllowed = Math.floor(maxAllowed / effortStep) * effortStep

  const roundedValue = Math.round(value / effortStep) * effortStep
  const clampedValue = Math.min(Math.max(0, roundedValue), maxAllowed)

  selectedPet.value.evs[stat] = clampedValue
}

const statFormat = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 6, useGrouping: false })
const individualMax = computed(() => resolveEnvironmentMechanics(gameDataStore.rules).individualValues.max)
const displayedIVs = computed(() => selectedPet.value && scaledIndividualValues(selectedPet.value, individualMax.value))
function editIndividualValue(stat: StatKey, value: number) {
  const pet = selectedPet.value
  if (!pet || value === displayedIVs.value?.[stat]) return
  pet.ivMax ??= individualValueSpread(individualMax.value)
  pet.ivMax[stat] = individualMax.value
  pet.ivs[stat] = value
}

const computedStats = computed(() => buildStatSteps(selectedPet.value, gameDataStore))
const initialStats = ref(computedStats.value)
watch([selectedPetId, () => selectedPet.value?.species, () => gameDataStore.rules], () => {
  initialStats.value = computedStats.value
})
function statDelta(stat: StatKey) {
  const before = initialStats.value[stat]?.total,
    after = computedStats.value[stat]?.total
  return before === undefined || after === undefined ? 0 : after - before
}

// 添加性格修正映射
const getNatureMultiplier = (id: string, stat: StatKey) => gameDataStore.getNature(id)?.multipliers[stat]

const debouncedSave = useDebounceFn(() => {
  if (!selectedPet.value) return

  try {
    delegate.persist()
  } catch {
    ElMessage.error('自动保存失败')
  }
}, 100)

// 监听精灵属性变化，触发保存和验证
watch(
  () => JSON.stringify(selectedPet.value),
  () => debouncedSave(),
)

// 普通技能变更处理
function changeSkill(position: number, next: string | undefined) {
  const pet = selectedPet.value
  if (!pet) return
  const previous = pet.skills[position]
  if (next && next !== previous && pet.skills.includes(next)) {
    ElMessage.warning('该技能已在其他槽位')
    return
  }
  if (next && requiresInheritance(next) && inheritedInOtherSlot(previous ?? '')) {
    ElMessage.warning('只能装备一个遗传技能')
    return
  }
  if (next) {
    if (position >= maxEquippedSkills) return
    pet.skills.splice(position, 1, next)
    if (requiresInheritance(next)) pet.inheritedSkill = next
  } else {
    pet.skills.splice(position, 1)
  }
  if (previous && previous === pet.inheritedSkill && !pet.skills.includes(previous)) delete pet.inheritedSkill
  debouncedSave()
}

// 导出队伍配置的包装函数
const handleExportTeamConfig = () => {
  delegate.exportTeam?.(currentTeam.value)
}

function handleTeamAction(action: string) {
  if (action === 'export') handleExportTeamConfig()
  else if (action === 'import') importTeamConfig()
  else if (action === 'help') showHelp.value = true
}
</script>

<style scoped>
/* 拖拽相关样式 */
.drag-handle {
  cursor: grab;
  user-select: none;
  touch-action: manipulation;
}

.drag-handle:active {
  cursor: grabbing;
}

/* sortablejs 拖拽样式 */
.sortable-ghost {
  opacity: 0.4;
  background: var(--el-color-primary-light-9);
}

.sortable-chosen {
  cursor: grabbing;
}

.sortable-drag {
  opacity: 0.8;
  transform: rotate(2deg);
}
</style>
