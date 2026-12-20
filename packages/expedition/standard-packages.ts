import workspaceBase from '../../packs/base/package.json' with { type: 'json' }
import recipe from './standard-packages.json' with { type: 'json' }

// The base is always built from this checkout. Release Please owns its version,
// while the immutable extension archives remain pinned in the recipe.
if (workspaceBase.name !== recipe.base.name || !workspaceBase.version) throw Error('Invalid expedition base package')
export default { ...recipe, base: { name: recipe.base.name, version: workspaceBase.version } }
