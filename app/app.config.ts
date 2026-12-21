export default defineAppConfig({
  ui: {
    colors: {
      primary: 'blueprint',
      neutral: 'slate',
      error: 'red'
    },
    button: {
      slots: { base: 'rounded-full font-semibold active:scale-[.97] transition-transform duration-150' }
    },
    input: {
      slots: { base: 'rounded-[10px]' }
    }
  }
})
