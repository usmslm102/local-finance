package api_test

import (
	"encoding/json"
	"net/http/httptest"
	"net/url"
	"testing"

	"local-finance/internal/models"
)

func TestTransactionCategorySelectionBeforePagination(t *testing.T) {
	_, router, database, cleanup := setupTestRouter(t)
	defer cleanup()

	account, err := database.GetOrCreateAccount("Fictional Bank", models.AccountTypeSavings, "", "XX1234", "", "", "", "", "", "", nil)
	if err != nil {
		t.Fatal(err)
	}
	for _, fixture := range []struct{ name, date, category string }{
		{"Lunch", "2026-08-03", "cat_food"},
		{"Electricity", "2026-08-02", "cat_bills"},
		{"Needs review", "2026-08-04", "cat_others"},
	} {
		_, err := database.UpsertTransaction(&models.Transaction{
			AccountID: account.ID, TxHash: fixture.name, TxDate: fixture.date,
			RawNarration: fixture.name, Amount: 100, TxType: models.TxTypeDebit,
			CategoryID: &fixture.category,
		})
		if err != nil {
			t.Fatal(err)
		}
	}

	for _, tc := range []struct {
		name  string
		query url.Values
		want  string
		total int
	}{
		{"first page", url.Values{"category_ids": {"cat_food", "cat_bills"}, "page_size": {"1"}}, "Lunch", 2},
		{"second page", url.Values{"category_ids": {"cat_food", "cat_bills"}, "page_size": {"1"}, "page": {"2"}}, "Electricity", 2},
		{"combined with search", url.Values{"category_ids": {"cat_food", "cat_bills"}, "search": {"Electricity"}}, "Electricity", 1},
		{"legacy category", url.Values{"category_id": {"cat_food"}}, "Lunch", 1},
		{"needs review", url.Values{"review_needed": {"true"}}, "Needs review", 1},
	} {
		t.Run(tc.name, func(t *testing.T) {
			response := httptest.NewRecorder()
			router.ServeHTTP(response, localTestRequest("GET", "/api/transactions?"+tc.query.Encode(), nil))
			var result struct {
				Items []models.Transaction `json:"items"`
				Total int                  `json:"total"`
			}
			if err := json.Unmarshal(response.Body.Bytes(), &result); err != nil || response.Code != 200 {
				t.Fatalf("failed to list transactions: %d %s", response.Code, response.Body.String())
			}
			if result.Total != tc.total || len(result.Items) != 1 || result.Items[0].RawNarration != tc.want {
				t.Fatalf("unexpected results: %+v", result)
			}
		})
	}
}
