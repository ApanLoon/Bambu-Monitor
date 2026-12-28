<script setup lang="ts">
import { computed, type PropType } from "vue";
import { Tray } from "../../../../server/src/shared/BambuAmsTypes";
import IconBambuLab from "../icons/IconBambuLab.vue"
import IconSpool from "../icons/IconSpool.vue"

const props = defineProps(
{
    tray:          { type: Object as PropType<Tray>,  required: true },
    isReading:     { type: Boolean, required: true},
    isRead:        { type: Boolean, required: true},
    isEmpty:       { type: Boolean, required: true},
    isBbl:         { type: Boolean, required: true},
    isLoaded:      { type: Boolean, required: true}
});

const fillStyle = computed(() =>
{
    let style = 
    {
        background: '#' + props.tray.tray_color,
        height: props.tray.remain + '%'
    };

    if (props.tray.cols.length === 1)
    {
        return style;
    }

    style.background = `linear-gradient(to right, ${props.tray.cols.map((col, index) => `#${col} ${index * 100 / (props.tray.cols.length - 1)}%`).join(', ')})`;
    return style;
});

</script>

<template>
    <local-tray :class="{'tray-is-loaded': isLoaded} ">
        <template v-if="isReading">
            <IconSpool class="icon-spool"></IconSpool>
        </template>
        <template v-if="isEmpty">
            <local-tray-text>
                <div>Empty</div>
            </local-tray-text>
        </template>
        <template  v-if="isRead && isEmpty === false">
            <local-tray-fill :style="fillStyle"></local-tray-fill>
            <IconBambuLab v-if="isBbl" class="icon-bbl"></IconBambuLab>
            <local-tray-text>
                <div>{{ props.tray.tray_type }}</div>
                <div>{{ props.tray.remain }}%</div>
                <div>~{{ props.tray.remain / 100 * Number(props.tray.tray_weight) }}g</div>
            </local-tray-text>
        </template>
    </local-tray>
</template>

<style scoped>
local-tray
{
    display: block;
    border: 1px solid var(--color-border);
    position: relative;
    transform: translateY(-50%);
    top: 50%;
}

.icon-spool
{
    display: block;
    margin: auto;
    margin-top: 0.5rem; /* TODO: Centre this properly */
    animation: spin 5s linear infinite ;
}
@keyframes spin
{
  100% {transform: rotate(360deg);}
}

local-tray local-tray-text
{
    display: block;
    color: white;
    filter:  brightness(.7);
    mix-blend-mode: difference;
    text-align: left;
    margin: 0.2rem;
}

.icon-bbl
{
    position: absolute;
    bottom: 0.2rem;
    right: 0.2rem;
    filter:  brightness(.7);
    mix-blend-mode: difference;
}

local-tray local-tray-fill
{
    display: block;
    border-top: 1px solid var(--color-border);
    position: absolute;
    width: 100%;
    bottom: 0px;
    z-index: -10;
}

.tray-is-loaded
{
    border: 1px solid var(--color-on);
}
</style>
