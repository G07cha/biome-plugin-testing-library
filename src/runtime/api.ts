// The only module that imports the Biome plugin API (R1: API is a developer preview).

export type {
	AnyJsAstNode,
	Binding,
	JsAstElement,
	JsAstNode,
	JsAstToken,
	JsMutation,
	JsNodeByKind,
	NodeKindSet,
	Reference,
	Rule,
	SemanticModel,
	SemanticRuleContext,
	Severity,
	TokenKindSet,
	TriviaPiece,
} from '@biomejs/runtime/plugin';
export {
	ast,
	createMutation,
	defineRule,
	factory,
	nodeKinds,
	registerDiagnostic,
	tokenKinds,
} from '@biomejs/runtime/plugin';
