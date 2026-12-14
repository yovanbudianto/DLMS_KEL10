package integrations

import (
	"context"
	"log/slog"

	"github.com/google/uuid"
)

type HoldReadyEvent struct {
	UserID    uuid.UUID
	BookID    uuid.UUID
	BookTitle string
}

type Notifier interface {
	NotifyHoldReady(ctx context.Context, event HoldReadyEvent) error
}

type LogNotifier struct {
	logger *slog.Logger
}

func NewLogNotifier(logger *slog.Logger) *LogNotifier {
	if logger == nil {
		logger = slog.Default()
	}
	return &LogNotifier{logger: logger}
}

func (n *LogNotifier) NotifyHoldReady(_ context.Context, event HoldReadyEvent) error {
	n.logger.Info("hold ready notification queued",
		"user_id", event.UserID.String(),
		"book_id", event.BookID.String(),
		"book_title", event.BookTitle,
	)
	return nil
}
