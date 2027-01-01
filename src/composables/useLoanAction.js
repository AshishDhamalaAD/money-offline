import { ref } from "vue"

// Runs a loan change from a sheet. The store rejects bad values with a sentence
// written for the user, so that message is shown as it is.
export function useLoanAction() {
  const error = ref("")
  const busy = ref(false)

  async function run(action) {
    if (busy.value) return false
    busy.value = true
    error.value = ""
    try {
      await action()
      return true
    } catch (failure) {
      console.error("Could not save the loan", failure)
      error.value = failure?.name === "LoanError" ? failure.message : "Could not save this change. Your entered values have been kept. Try again."
      return false
    } finally {
      busy.value = false
    }
  }

  return { error, busy, run }
}
