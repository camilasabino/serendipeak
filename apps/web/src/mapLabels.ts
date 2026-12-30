/** The map-label values of tokens.css, for the globe's canvas, which cannot read CSS; mapLabels.spec.ts compares them. */
export const MAP_LABELS = {
	ink: '#18171b',
	paper: '#f1e9e2',
	figure: '#f0a266',
	mark: '#ff7a3d',
	line: '#e08e47',
	sign: {
		name: {
			size: 15,
			weight: 650
		},
		elevation: {
			size: 14,
			weight: 560
		},
		leader: 30,
		height: 30,
		paddingX: 14,
		edge: 2.5
	},
	plate: {
		size: 13,
		weight: 650,
		height: 24,
		paddingX: 10
	}
} as const;
