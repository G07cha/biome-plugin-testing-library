/** ESLint-compatible `{{ key }}` message interpolation. */
export function interpolate(template: string, data: Record<string, unknown> | undefined): string {
	if (!data) return template;
	return template.replace(/\{\{([^{}]+?)\}\}/g, (whole, key: string) => {
		const k = key.trim();
		return k in data ? String(data[k]) : whole;
	});
}
