package api_test

import (
	"encoding/json"
	"net/http/httptest"
	"testing"

	"local-finance/internal/db"
	"local-finance/internal/models"
)

func TestTransactionTotalsUseFilteredRecordsAcrossPages(t *testing.T) {
	_, router, database, cleanup := setupTestRouter(t)
	defer cleanup()
	account, err := database.GetOrCreateAccount("Test Bank", models.AccountTypeSavings, "", "1234", "", "", "", "", "", "", nil)
	if err != nil {
		t.Fatal(err)
	}
	add := func(name, category string, kind models.TxType, amount float64, transfer, excluded bool) string {
		t.Helper()
		tx := models.Transaction{
			AccountID: account.ID, TxHash: name, TxDate: "2026-10-01", RawNarration: name,
			CategoryID: &category, TxType: kind, Amount: amount, IsTransfer: transfer, IsExcluded: excluded,
		}
		if _, err := database.UpsertTransaction(&tx); err != nil {
			t.Fatal(err)
		}
		return tx.ID
	}
	add("Lunch", "cat_food", models.TxTypeDebit, 100, false, false)
	add("Refund", "cat_bills", models.TxTypeCredit, 80, false, false)
	add("Excluded", "cat_food", models.TxTypeDebit, 300, false, true)
	add("Transfer", "cat_bills", models.TxTypeDebit, 400, true, false)
	add("Other category", "cat_shopping", models.TxTypeDebit, 500, false, false)
	shared := add("Shared dinner", "cat_food", models.TxTypeDebit, 200, true, false)
	if _, err := database.Exec(`INSERT INTO splitwise_entries
		(id,group_name,person,tx_date,description,category,cost_cents,net_cents,share_cents,kind,status,transaction_id,category_id)
		VALUES ('shared','Test group','Test person','2026-10-01','Dinner','Food & Dining',20000,0,5500,'EXPENSE','CONFIRMED',?,'cat_food')`, shared); err != nil {
		t.Fatal(err)
	}

	for _, tc := range []struct {
		name, query     string
		count, pageSize int
		totals          db.TransactionTotals
	}{
		{"first page", "category_ids=cat_food&category_ids=cat_bills&page_size=1", 5, 1, db.TransactionTotals{Debits: 155, Credits: 80}},
		{"second page", "category_ids=cat_food&category_ids=cat_bills&page_size=1&page=2", 5, 1, db.TransactionTotals{Debits: 155, Credits: 80}},
		{"credit filter", "category_ids=cat_food&category_ids=cat_bills&tx_type=CREDIT", 1, 1, db.TransactionTotals{Credits: 80}},
		{"no matches", "search=unknown", 0, 0, db.TransactionTotals{}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			response := httptest.NewRecorder()
			router.ServeHTTP(response, localTestRequest("GET", "/api/transactions?include_totals=true&"+tc.query, nil))
			var result struct {
				Items  []models.Transaction  `json:"items"`
				Total  int                   `json:"total"`
				Totals *db.TransactionTotals `json:"totals"`
			}
			if err := json.Unmarshal(response.Body.Bytes(), &result); err != nil || response.Code != 200 {
				t.Fatalf("failed to list transactions: %d %s", response.Code, response.Body.String())
			}
			if result.Total != tc.count || len(result.Items) != tc.pageSize || result.Totals == nil || *result.Totals != tc.totals {
				t.Fatalf("got %d records, %d visible rows and totals %+v, want %d records, %d visible rows and totals %+v",
					result.Total, len(result.Items), result.Totals, tc.count, tc.pageSize, tc.totals)
			}
		})
	}
}
