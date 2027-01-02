# Project Features

This document provides a crystal clear and detailed overview of the features implemented in the **Money** application.

## 1. Core Bookkeeping

The application is designed around the concept of "Books" (ledgers) to manage finances for different contexts (e.g., Personal, Business, Travel).

- **Multi-Book Management**: Users can create and switch between multiple independent books.
- **My Books Order**: Books with the most recently added or edited transactions appear first, regardless of the transaction date. Books without transaction activity appear last; ties use book creation date, then ID, newest first. Deleting or restoring transactions recalculates the order from current transactions.
- **Dashboard**: A central hub providing an overview of the current book's financial status.

### Share Loan books

Creating a book offers two types: Regular and Share Loan. A Share Loan book tracks a loan taken against pledged shares and does not count towards Total balance.

- **Loan Form**: Name, bank, first loan or renewal, Nepali start and end dates (one Nepali year by default), amount, fees and the agreed extra rate. The loan management fee defaults to 0.75% for a first loan and 0.15% for a renewal. CICL Charge (222.50) and Pledge Fee (50.00) are filled in and editable.
- **Loan Dates**: Every date on the loan, payment, fee, repayment and share forms can be entered in English or Nepali, and the other one fills in.
- **Interest Rate**: Final rate = bank's base rate + agreed extra rate. Type either the base or the final rate for a Nepali month and the other is filled in. The extra rate is fixed for a term.
- **Past Loans**: With a past start date, the form lists every month so far for its rate and every finished quarter for its payment.
- **Schedule**: Each Nepali month shows its dates, passed and total days, rate, interest so far, full interest and status. A month without a rate uses the month before it and is marked as estimated.
- **Quarterly Payments**: Interest is due at the end of Asar, Aswin, Poush and Chaitra, and on the loan's last day. Marking a quarter as paid records the date and the actual amount, which can differ from the calculated one.
- **Cost**: Shows interest only, and interest plus all fees, as paid so far and for the full term. Other fees can be added. Totals across all terms appear after a renewal.
- **Rates**: Chart and table of monthly base and final rates, compared with the same months of the previous term.
- **Renew or Repay**: From the last day, a loan can be renewed as a new term in the same book or marked as repaid.
- **Reminders**: The loan page, dashboard card and daily reminders cover missing rates, interest due within 7 days or overdue, and a loan ending within 30 days. Notifications show no amounts.
- **Shares**: The Shares tab tracks what the loan money buys. Record buys, sells, right shares, bonus shares, cash dividends and money put in or taken out. Buys and sells use the final total from the broker bill, and "Save and add another" speeds up entering old trades.
- **Cash Left**: Loan amount minus fees, interest paid and buys, plus sells and dividends. Spending more than is left is allowed with a warning and counts as paid from your own pocket. Shares and cash carry on after a renewal.
- **Profit or Loss**: Shows the result if everything were closed today, how it is worked out, and how much more the shares must earn to cover interest and fees. The dashboard card shows the same result.
- **Holdings**: One average cost per company, with latest price, value after estimated selling charges and tax, profit or loss and break-even price. Shares can't be sold before they were bought, also after editing old entries.
- **Share Prices**: Fetched from ShareSansar, or MeroLagani if that fails, when a loan with shares is opened and with Update prices. A price can also be typed by hand. Offline, the last prices stay with their date.
- **Profit History**: Finished profit for the whole loan or one loan year, a chart and table by Nepali month, and every entry with its profit.
- **Export**: PDF and CSV statements for each term, with the whole loan's share figures and history.

## 2. Transaction Management

Comprehensive tools for recording and managing financial transactions.

- **Record Transactions**: Support for both Income and Expense entries.
- **New Transaction Items**: New transactions and new recurring transactions start with one blank product item (quantity 1) and the Products section expanded, ready for entry.
- **Nepali Calendar Recurring**: A recurring transaction can be scheduled on the Nepali (Bikram Sambat) calendar. Choose Calendar: Nepali (BS) and pick the start date by BS year, month and day. Monthly, Start of month, End of month and Yearly then follow Nepali months (for example rent on the 17th of every Nepali month; days past a shorter month's end fall on its last day). Reminders, the due prompt and the badge show BS dates; Review still opens the normal transaction form with the matching AD date.
- **Custom Repeats**: Repeats → "Custom…" sets schedules the fixed options can't: every N days, weeks, months or years; specific weekdays (e.g. every 2 weeks on Sunday and Wednesday); a day of the month every N months; or the Nth weekday of the month (1st-4th or Last, e.g. 2nd Saturday, optionally every N months). Works on the English or Nepali calendar. The form previews the schedule and the first reminder date, and the list and due prompt show readable labels such as "2nd Saturday of every month".
- **Recurring Review Preview**: Due recurring transactions show their product names beneath the title so entries can be identified before opening Review. Multiple product names wrap onto additional lines. The Recurring tab in book settings shows the same product names on each entry.
- **Detailed Entry Fields**:
  - **Date**: Transaction date.
  - **Amount**: Total transaction value.
  - **Category**: Classify transactions (e.g., Food, Transport) for better organization.
  - **Contact**: Associate transactions with specific people or entities (Payee/Payer).
  - **Payment Mode**: Specify the method of payment (e.g., Cash, Card, UPI).
  - **Discount & Charges**: Add specific adjustments to the final amount.
  - **Attachments**: Upload multiple images (receipts, bills) directly from the device. Photos taken offline stay on this device with immediate previews, including after reload, and upload before data sync when reconnected. The queue holds up to 20 photos / 40 MB; Sync settings show waiting/failed photos and Retry now.
- **Calculations**: Automatic computation of totals based on line items, discounts, and extra charges.

## 3. Inventory & Product Management

Manage items and services associated with transactions.

- **Product List**: Maintain a catalog of products or services.
- **Rate History**: Track the history of product rates over time (`/book/:bookId/products/:productId/history`).
- **Line Items**: Add multiple products to a single transaction entry.
- **Attachments**: Upload product images for better identification.

## 4. Data Management & Settings

Extensive configuration options to tailor the application to user needs.

- **Contact Management**: Create, edit, and manage a list of contacts (`/settings/contacts`).
- **Category Management**: Customize transaction categories (`/book/:bookId/settings/categories`).
- **Payment Modes**: Define and manage available payment methods (`/book/:bookId/settings/payment-modes`).
- **Theme Settings**: Appearance tab with Light / Dark / System options that persist per device.
- **Database Reset**: Option to completely wipe the local database and start fresh.
- **Firebase Sync**: Settings > Sync connects Money to a private Cloud Firestore ledger using Web App settings entered on the device. Migrate the primary device, then sign in with the same Google account on additional devices. Offline edits sync automatically on reconnect, and concurrent edits appear for review. Receipt and product photos continue using the existing photo host. [Firebase setup and migration](specs/firebase-migration.md)

## 5. Security

Robust security features to protect your financial data.

- **Transaction Trash**: Delete from a card's swipe action, long-press actions, the transaction edit page or bulk selection to move transactions to Trash. Restore them from Book Settings for 30 days on this device, or delete them permanently. Trash shows items with quantity, rate and amount, plus categories, payment method, contact, description and receipt images when recorded. Labels are preserved at deletion; older entries resolve available references. Trash is excluded from backups and sync.
- **Safe Descriptions**: Legacy transaction HTML is shown as plain text in lists, charts, search and exports.
- **Security Locks**: Multiple layers of protection to secure your financial data.
  - **6-Digit PIN Lock**: Set a mandatory 6-digit PIN to secure the app. Supports dynamic light and dark modes. PINs are salted and hashed; five failed attempts trigger a persistent, escalating lockout.
  - **Biometric Lock**: Secure the application with your device's native biometric authentication (Fingerprint, FaceID, TouchID).
  - **Biometric Fallback**: If biometric authentication fails, users can automatically fall back to their 6-digit PIN for entry.
  - **Enforced Security**: Enabling Biometric lock automatically requires setting up a PIN to ensure constant access.
  - **Verification Flow**: Disabling either PIN or Biometric lock requires entering your current 6-digit PIN for verification.
  - **Polished Experience**: Smooth transition animations on successful authentication and refined UI elements (keys, icons) for a premium feel.
  - **Local Authentication**: Uses the Web Authentication API (WebAuthn) for secure, local-only verification without sending biometric data to any server.
  - **Auto-Lock**: Automatically locks the app on startup.
  - **Auto-Lock Timeout**: Configurable inactivity/background timeout (5, 10, 15, 20, 25, or 30 minutes) to automatically re-lock the app.

## 6. Analytics & Visualization

Visual tools to understand spending habits and financial trends.

- **Charts**: Dedicated charts page (`/book/:bookId/charts`) featuring:
  - **Monthly View**: Line chart showing outgoing transactions by month.
  - **Yearly View**: Line chart showing outgoing transactions by year.
  - **Comparison View**: Bar chart comparing monthly expenses year-over-year.
  - **Summary Tables**: Detailed product and category-wise summaries for the selected period.
  - **Interactive Drill-down**: Click on any category or product in the summary tables to open a detailed modal with per-transaction and per-line-item breakdowns (supports multi-product transactions).
  - **Enhanced Filtering**:
    - **Global Date Filter**: Quickly switch between common ranges (This Month, Last Year, etc.) or set custom dates.
    - **Advanced Filters**: Include/Exclude Categories and Products with multi-select pickers, plus transaction type toggles.
    - **Active Filter Chips**: Visual indicators for every include/exclude filter with instant tap-to-remove behavior.

## 7. Technical & Infrastructure

Built with modern web technologies for performance and reliability.

- **Offline-First Architecture**:
  - **Local Storage**: Uses **Dexie.js** (IndexedDB wrapper) to store all data locally on the device, ensuring full functionality without an internet connection.
  - **PWA (Progressive Web App)**: Installable on devices, capable of working offline, and provides an app-like experience.
- **Data Synchronization**:
  - **Server Sync**: Capability to sync local data with a backend server (`ServerSync` component).
  - **Bandwidth Optimization**: Data is compressed (GZIP) before uploading to ensure fast and efficient synchronization.
  - **Sync Status**: Visual indicators for data synchronization state.
- **Backup & Restore**:
  - **Manual Import/Export**: Export data to a file for backup and import it back when needed.
  - **Backup History**: Shows the last JSON backup generated on this device. Download initiation does not confirm that the file was saved. Receipt files, Trash, and device settings are not bundled.
  - **Backup Reminders**: Off by default, with 7-, 14-, and 30-day intervals. In-app reminders offer a 24-hour snooze; no recorded backup means an immediate reminder when enabled.
  - **Storage Health**: Shows estimated site storage usage where supported, with warnings at 80% in settings and across the unlocked app. Global warnings can be hidden for 24 hours.
  - **Persistent Storage**: Offers a browser persistence request with clear status. Persistence reduces automatic eviction risk and does not replace backups.

## 8. User Interface & Experience (UI/UX)

Polished interface for a premium user experience.

- **Dark Mode**: Full system-wide dark mode support for low-light environments.
- **Theme Preference**: Appearance settings let users force Light/Dark or follow the system theme with instant UI updates.
- **Image Gallery**: Integrated **LightGallery** for viewing transaction attachments with zoom and swipe gestures.
- **Image Upload**: Seamless image uploading using **FilePond** with drag-and-drop support, image previews, and validation.
- **Toast Notifications**: Non-intrusive feedback messages for user actions (success, error).
- **Searchable Selects**: Multi-select capable dropdowns with search, hidden selected options to prevent duplicates, and clear-all buttons for fast adjustments in forms and filters.
- **Responsive Design**: Optimized for both desktop and mobile devices.

- **Device secret storage**: API tokens are encrypted on secure origins using a device-local key. Non-secure contexts show a legacy-storage warning. App records are not encrypted by this feature.
- **Touch charts**: Larger tooltips and point hit areas make month/year charts easier to inspect on a phone.

### Accessibility and recovery feedback

- Shared dialogs, bottom sheets, attachment galleries, and lock overlays coordinate keyboard focus. Tab stays in the active dialog; Escape closes only its top dismissible layer. Closing restores focus, and background content stays inert until overlays close.
- Searchable selects support keyboard opening, arrow/Home/End navigation, Enter selection, Escape, and Tab. Shared fields associate labels, required state, and error descriptions with their inputs. Icon actions have names and visible focus indicators in both themes.
- Tap a transaction card to open it or long press to show its actions; the bottom Open and Actions buttons are hidden. Swipe right to reveal Duplicate on the left, or swipe left to reveal Delete on the right. Master-data rows and book navigation also have keyboard actions.
- Database read failures show persistent recovery actions instead of successful empty states or initial zero totals. Read retries preserve filters and pagination; failed refreshes label retained data as potentially outdated. Failed forms keep their input and explain a next action.
- Backup/reset and image deletion use app feedback and confirmations. Import success offers Reload app explicitly. Restore remains table-by-table: replacement failures may leave partial changes, and the message directs users to review records before retrying. This does not add atomic restore or a new backup format.
- Device settings must load before routed content and background services start. A failed initialization offers Retry and Reload app.
