<script setup>
import { adDate, bsDate, dayCount, dayCountLabel, loanMoney, ratePercent } from "@/utils/loanFormat"
import { monthLabel } from "@/utils/shareLoan"
import BaseButton from "@/components/common/BaseButton.vue"
import StatusBadge from "@/pages/loan-details/StatusBadge.vue"

defineProps({ schedule: { type: Object, required: true } })
defineEmits(["rate", "pay"])

const headings = ["Month", "Start", "End", "Days", "Base", "Final rate", "So far", "Total", "Status"]
</script>

<template>
  <div class="overflow-x-auto rounded-sm bg-white shadow-sm ring-1 ring-gray-100 dark:bg-gray-900 dark:ring-gray-800">
    <table class="w-full whitespace-nowrap text-sm tabular-nums text-gray-700 dark:text-gray-200">
      <thead class="bg-gray-50 text-xs text-gray-500 dark:bg-gray-800 dark:text-gray-300">
        <tr>
          <th
            v-for="(heading, index) in headings"
            :key="heading"
            scope="col"
            :class="['px-3 py-2 font-medium', index > 2 && index < 8 ? 'text-right' : 'text-left']"
          >
            {{ heading }}
          </th>
        </tr>
      </thead>
      <tbody v-for="quarter in schedule.quarters" :key="quarter.key" class="border-t border-gray-200 dark:border-gray-700">
        <tr v-for="month in quarter.months" :key="month.key">
          <th scope="row" class="px-3 py-2 text-left font-medium text-gray-900 dark:text-gray-100">{{ monthLabel(month.key) }}</th>
          <td class="px-3 py-2">{{ adDate(month.start) }}</td>
          <td class="px-3 py-2">{{ adDate(month.end) }}</td>
          <td class="px-3 py-2 text-right">{{ dayCount(month) }}</td>
          <td class="px-3 py-2 text-right">{{ ratePercent(month.baseRate) }}</td>
          <td class="px-3 py-2 text-right">
            <button
              type="button"
              class="rounded-sm font-medium text-indigo-600 underline-offset-2 hover:underline dark:text-indigo-300"
              :aria-label="`Edit ${monthLabel(month.key)} rate, ${ratePercent(month.rate)}${month.estimated ? ', estimated' : ''}`"
              @click="$emit('rate', month)"
            >
              {{ ratePercent(month.rate) }}{{ month.estimated ? " est." : "" }}
            </button>
          </td>
          <td class="px-3 py-2 text-right">{{ loanMoney(month.accrued) }}</td>
          <td class="px-3 py-2 text-right font-medium text-gray-900 dark:text-gray-100">{{ loanMoney(month.total) }}</td>
          <td class="px-3 py-2"><StatusBadge :status="month.status" /></td>
        </tr>
        <tr class="bg-gray-50 dark:bg-gray-800/60">
          <th scope="row" colspan="6" class="px-3 py-2 text-left font-medium">
            Due {{ bsDate(quarter.dueDate) }}
            <span class="font-normal text-gray-500 dark:text-gray-400">· {{ dayCountLabel(quarter) }}</span>
            <span v-if="quarter.payment" class="font-normal text-gray-500 dark:text-gray-400">
              · Paid {{ loanMoney(quarter.payment.amount) }} on {{ bsDate(quarter.payment.date) }}
              <template v-if="quarter.difference">
                ({{ loanMoney(Math.abs(quarter.difference)) }} {{ quarter.difference > 0 ? "more" : "less" }} than calculated)
              </template>
            </span>
          </th>
          <td class="px-3 py-2 text-right">{{ loanMoney(quarter.accrued) }}</td>
          <td class="px-3 py-2 text-right font-semibold text-gray-900 dark:text-gray-100">{{ loanMoney(quarter.total) }}</td>
          <td class="px-3 py-2">
            <span class="flex items-center gap-2">
              <StatusBadge :status="quarter.status" />
              <BaseButton size="sm" variant="ghost" :aria-label="`${quarter.payment ? 'Edit payment' : 'Mark as paid'}, due ${bsDate(quarter.dueDate)}`" @click="$emit('pay', quarter)">
                {{ quarter.payment ? "Edit" : "Mark paid" }}
              </BaseButton>
            </span>
          </td>
        </tr>
      </tbody>
      <tfoot class="border-t-2 border-gray-300 font-semibold text-gray-900 dark:border-gray-600 dark:text-gray-100">
        <tr>
          <th scope="row" colspan="3" class="px-3 py-2 text-left">Total</th>
          <td class="px-3 py-2 text-right">{{ dayCount({ ...schedule.totals, months: schedule.months }) }}</td>
          <td></td>
          <td class="px-3 py-2 text-right">{{ ratePercent(Math.round(schedule.totals.averageRate * 100) / 100) }}</td>
          <td class="px-3 py-2 text-right">{{ loanMoney(schedule.totals.accrued) }}</td>
          <td class="px-3 py-2 text-right">{{ loanMoney(schedule.totals.scheduled) }}</td>
          <td></td>
        </tr>
      </tfoot>
    </table>
  </div>
</template>
