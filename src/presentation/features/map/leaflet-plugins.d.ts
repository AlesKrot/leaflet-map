import type { Control, ControlOptions, Layer } from 'leaflet'

declare module 'leaflet' {
  interface PanelLayerDefinition {
    name?: string
    icon?: string
    layer?: Layer
    active?: boolean
    group?: string
    collapsed?: boolean
    layers?: PanelLayerDefinition[]
  }

  interface PanelLayersOptions extends ControlOptions {
    collapsed?: boolean
    collapsibleGroups?: boolean
    selectorGroup?: boolean
    compact?: boolean
    title?: string
    className?: string
  }

  namespace control {
    function panelLayers(
      baseLayers: PanelLayerDefinition[],
      overlays: PanelLayerDefinition[],
      options?: PanelLayersOptions,
    ): Control
  }
}

export {}
