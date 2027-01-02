import { toCsv } from "@/utils/csvExport"
import { adDate, bsDate, dayCount, loanMoney, ratePercent } from "@/utils/loanFormat"
import { buildLoanPdf } from "@/utils/loanPdf"
import { buildSchedule, monthLabel, sortTerms } from "@/utils/shareLoan"
import { shareCsvTables, sharePdfSections } from "@/utils/shareReport"
import { fileName, useDataExport } from "@/composables/useDataExport"
import { useSharePrices } from "@/composables/useSharePrices"

const STATUS = { paid: "Paid", overdue: "Overdue", due: "Due soon", upcoming: "Not due yet", past: "Past", current: "Current", future: "Future" }
const KIND = { new: "First loan", renewal: "Renewal" }
const right = (label, width) => ({ label, width, align: "right" })

function sortedFees(term) {
  return [...term.fees].sort((a, b) => a.date.localeCompare(b.date))
}

// Each term gets its own file name, so a renewal does not replace the last export.
function exportName(book, term, extension) {
  const position = sortTerms(book.loan.terms).findIndex((item) => item.id === term.id) + 1
  return fileName(book.loan.terms.length > 1 ? `${book.name} term ${position}` : book.name, extension)
}

export function useLoanExport() {
  const { shareOrDownload } = useDataExport()
  const { market, load } = useSharePrices()

  // Plain numbers and ISO dates, so a spreadsheet can calculate with them.
  async function buildCsvFile(book, term, today) {
    await load()
    const { months, quarters, totals } = buildSchedule(term, today)
    const money = (value) => value.toFixed(2)
    const paidQuarters = new Set(quarters.filter((quarter) => quarter.payment).map((quarter) => quarter.key))

    const tables = [
      toCsv(["Loan", book.name], [
        ["Bank", book.loan.bank],
        ["Type", KIND[term.kind]],
        ["Start date", term.start_date],
        ["End date", term.end_date],
        ["Loan amount", money(term.amount)],
        ["Agreed extra rate %", term.extra_rate],
        ["Repaid on", term.repaid_on || ""],
      ]),
      toCsv(
        ["Month", "Start date", "End date", "Passed days", "Total days", "Base rate %", "Final rate %", "Rate source", "Amount so far", "Total amount", "Status", "Paid"],
        months.map((month) => [
          monthLabel(month.key), month.start, month.end, month.passedDays, month.days, month.baseRate, month.rate,
          month.estimated ? "Estimated" : "Entered", money(month.accrued), money(month.total), STATUS[month.status],
          paidQuarters.has(month.quarterKey) ? "Yes" : "No",
        ]),
      ),
      toCsv(
        ["Quarter due", "Calculated interest", "Amount paid", "Date paid", "Status"],
        quarters.map((quarter) => [
          quarter.dueDate, money(quarter.total), quarter.payment ? money(quarter.payment.amount) : "",
          quarter.payment?.date, STATUS[quarter.status],
        ]),
      ),
      toCsv(["Fee", "Date", "Amount"], sortedFees(term).map((fee) => [fee.name, fee.date, money(fee.amount)])),
      toCsv(["Total", "Paid so far", "Full term"], [
        ["Interest only", money(totals.interestPaid), money(totals.interestTotal)],
        ["Fees", money(totals.feesPaid), money(totals.feesTotal)],
        ["Interest and all fees", money(totals.costPaid), money(totals.costTotal)],
      ]),
      ...shareCsvTables(book.loan, market.value.prices, today),
    ]

    // The BOM makes Excel read the file as UTF-8.
    const blob = new Blob(["\uFEFF", tables.join("\r\n")], { type: "text/csv;charset=utf-8" })
    return new File([blob], exportName(book, term, "csv"), { type: "text/csv" })
  }

  async function buildPdfFile(book, term, today) {
    await load()
    const { months, quarters, totals } = buildSchedule(term, today)

    const blob = await buildLoanPdf({
      title: book.name,
      subtitle: `Share loan · ${adDate(term.start_date)} – ${adDate(term.end_date)}`,
      generatedLabel: adDate(today),
      boxes: [
        { label: "Loan amount", value: term.amount },
        { label: "Interest paid", value: totals.interestPaid },
        { label: "Interest + fees paid", value: totals.costPaid },
      ],
      details: [
        [book.loan.bank, KIND[term.kind], `Agreed extra rate ${ratePercent(term.extra_rate)}`, term.repaid_on && `Repaid ${adDate(term.repaid_on)}`]
          .filter(Boolean).join(" · "),
        `Full-term interest ${loanMoney(totals.interestTotal)} · Full-term cost with fees ${loanMoney(totals.costTotal)}`,
      ],
      sections: [
        {
          title: "Monthly interest",
          columns: [
            { label: "Month", width: 80 }, { label: "Dates", width: 130 }, right("Days", 45), right("Base", 50),
            right("Final", 52), right("So far", 79), right("Total", 79),
          ],
          rows: [
            ...months.map((month) => ({
              cells: [
                monthLabel(month.key), `${adDate(month.start)} – ${adDate(month.end)}`, dayCount(month),
                ratePercent(month.baseRate), `${ratePercent(month.rate)}${month.estimated ? "*" : ""}`,
                loanMoney(month.accrued), loanMoney(month.total),
              ],
            })),
            {
              bold: true,
              cells: ["Total", "", dayCount({ ...totals, months }), "", ratePercent(Number(totals.averageRate.toFixed(2))), loanMoney(totals.accrued), loanMoney(totals.scheduled)],
            },
          ],
        },
        {
          title: months.some((month) => month.estimated) ? "Quarterly payments (* estimated rate)" : "Quarterly payments",
          columns: [{ label: "Due", width: 130 }, { label: "Status", width: 85 }, right("Calculated", 90), { label: "Paid on", width: 120 }, right("Paid", 90)],
          rows: quarters.map((quarter) => ({
            cells: [
              bsDate(quarter.dueDate), STATUS[quarter.status], loanMoney(quarter.total), bsDate(quarter.payment?.date),
              quarter.payment ? loanMoney(quarter.payment.amount) : "",
            ],
          })),
        },
        {
          title: "Fees",
          columns: [{ label: "Fee", width: 255 }, { label: "Date", width: 150 }, right("Amount", 110)],
          rows: [
            ...sortedFees(term).map((fee) => ({ cells: [fee.name, bsDate(fee.date), loanMoney(fee.amount)] })),
            { bold: true, cells: ["Total", "", loanMoney(totals.feesTotal)] },
          ],
        },
        ...sharePdfSections(book.loan, market.value.prices, today),
      ],
    })

    return new File([blob], exportName(book, term, "pdf"), { type: "application/pdf" })
  }

  return { buildCsvFile, buildPdfFile, shareOrDownload }
}
