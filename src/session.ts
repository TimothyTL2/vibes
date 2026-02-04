// Types
export type Statement = {
  text: string;
  previousText: string | null;
  createdBy: string;
  present: string[];
  responses: Record<string, boolean>;
};

export type Session = {
  context: string | null;
  statements: Statement[];
  liveStatementIndex: number | null;
  showVetoed: boolean;
};

// Actions
export type AddStatementAction = {
  type: 'ADD_STATEMENT';
  payload: {
    text: string;
    createdBy: string;
    presentUsers: string[];
  };
};

export type RespondToStatementAction = {
  type: 'RESPOND_TO_STATEMENT';
  payload: {
    statementIndex: number;
    userId: string;
    response: boolean;
  };
};

export type UpdatePresenceAction = {
  type: 'UPDATE_PRESENCE';
  payload: {
    userId: string;
    action: 'add' | 'remove';
  };
};

export type EditStatementAction = {
  type: 'EDIT_STATEMENT';
  payload: {
    statementIndex: number;
    newText: string;
    editorId: string;
  };
};

export type SessionAction = AddStatementAction | RespondToStatementAction | UpdatePresenceAction | EditStatementAction;

// Helpers
export function initSession(context: string | null = null): Session {
  return {
    context,
    statements: [],
    liveStatementIndex: null,
    showVetoed: false,
  };
}

export function isResolved(statement: Statement): boolean {
  return Object.keys(statement.responses).length === statement.present.length;
}

export function isAgreed(statement: Statement): boolean {
  return isResolved(statement) && Object.values(statement.responses).every(v => v === true);
}

export function isVetoed(statement: Statement): boolean {
  return isResolved(statement) && !isAgreed(statement);
}

export function getLiveStatement(session: Session): Statement | null {
  if (session.liveStatementIndex === null) return null;
  return session.statements[session.liveStatementIndex] ?? null;
}

export function getAgreedStatements(session: Session): Statement[] {
  return session.statements.filter(isAgreed);
}

export function getVetoedStatements(session: Session): Statement[] {
  return session.statements.filter(isVetoed);
}

function selectNextLiveStatementIndex(session: Session): number | null {
  const unresolvedStatements = session.statements.filter(s => !isResolved(s));
  if (unresolvedStatements.length === 0) return null;

  // Count resolved statements per creator
  const resolvedCountByCreator = new Map<string, number>();
  for (const s of session.statements.filter(isResolved)) {
    resolvedCountByCreator.set(s.createdBy, (resolvedCountByCreator.get(s.createdBy) || 0) + 1);
  }

  // Sort: prioritize creators with fewer resolved statements, then original order
  const sorted = [...unresolvedStatements].sort((a, b) => {
    const aCount = resolvedCountByCreator.get(a.createdBy) || 0;
    const bCount = resolvedCountByCreator.get(b.createdBy) || 0;
    if (aCount !== bCount) return aCount - bCount;
    return session.statements.indexOf(a) - session.statements.indexOf(b);
  });

  return session.statements.indexOf(sorted[0]);
}

// Reducer
export function sessionReducer(session: Session, action: SessionAction): Session {
  switch (action.type) {
    case 'ADD_STATEMENT': {
      const newStatement: Statement = {
        text: action.payload.text,
        previousText: null,
        createdBy: action.payload.createdBy,
        present: action.payload.presentUsers,
        responses: {},
      };

      const updatedSession = {
        ...session,
        statements: [...session.statements, newStatement],
      };

      // Set live statement if none exists
      return {
        ...updatedSession,
        liveStatementIndex: session.liveStatementIndex !== null
          ? session.liveStatementIndex
          : selectNextLiveStatementIndex(updatedSession),
      };
    }

    case 'RESPOND_TO_STATEMENT': {
      const { statementIndex, userId, response } = action.payload;

      if (statementIndex < 0 || statementIndex >= session.statements.length) {
        return session;
      }

      const updatedSession = {
        ...session,
        statements: session.statements.map((statement, index) =>
          index === statementIndex
            ? {
                ...statement,
                responses: { ...statement.responses, [userId]: response },
              }
            : statement
        ),
      };

      // Check if resolved and was the live statement
      const updatedStatement = updatedSession.statements[statementIndex];
      const isNowResolved = isResolved(updatedStatement);
      const wasLive = session.liveStatementIndex === statementIndex;

      return {
        ...updatedSession,
        liveStatementIndex: isNowResolved && wasLive
          ? selectNextLiveStatementIndex(updatedSession)
          : session.liveStatementIndex,
      };
    }

    case 'UPDATE_PRESENCE': {
      const { userId, action: presenceAction } = action.payload;

      const updatedSession = {
        ...session,
        statements: session.statements.map(statement => {
          // Only update unresolved statements
          if (isResolved(statement)) return statement;

          if (presenceAction === 'add') {
            if (statement.present.includes(userId)) return statement;
            return { ...statement, present: [...statement.present, userId] };
          } else {
            // Never remove creator from their own statement
            if (statement.createdBy === userId) return statement;
            const { [userId]: _, ...remainingResponses } = statement.responses;
            return {
              ...statement,
              present: statement.present.filter(id => id !== userId),
              responses: remainingResponses,
            };
          }
        }),
      };

      // Check if live statement became resolved due to presence change
      let needsNewLive = false;
      if (session.liveStatementIndex !== null) {
        const liveStatement = updatedSession.statements[session.liveStatementIndex];
        if (liveStatement && isResolved(liveStatement)) {
          needsNewLive = true;
        }
      }

      return {
        ...updatedSession,
        liveStatementIndex: needsNewLive || session.liveStatementIndex === null
          ? selectNextLiveStatementIndex(updatedSession)
          : session.liveStatementIndex,
      };
    }

    case 'EDIT_STATEMENT': {
      const { statementIndex, newText, editorId } = action.payload;

      if (statementIndex < 0 || statementIndex >= session.statements.length) {
        return session;
      }

      // Update statement text, store previous, transfer ownership to editor, clear votes, editor auto-agrees
      return {
        ...session,
        statements: session.statements.map((statement, index) =>
          index === statementIndex
            ? {
                ...statement,
                previousText: statement.text,
                text: newText,
                createdBy: editorId,
                responses: { [editorId]: true },
              }
            : statement
        ),
      };
    }

    default:
      return session;
  }
}
