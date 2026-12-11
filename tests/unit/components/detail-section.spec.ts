import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import DetailSection from '@/components/common/DetailSection.vue'

describe('DetailSection titleGap', () => {
  it('uses the default 24px title gap without the tight class', () => {
    const wrapper = mount(DetailSection, { props: { title: '项目画廊' } })
    expect(wrapper.find('section.ds').exists()).toBe(true)
    expect(wrapper.find('section.ds--title-tight').exists()).toBe(false)
    expect(wrapper.find('h2.ds__title').text()).toBe('项目画廊')
  })

  it('applies ds--title-tight when titleGap is tight', () => {
    const wrapper = mount(DetailSection, { props: { title: '项目画廊', titleGap: 'tight' } })
    expect(wrapper.find('section.ds--title-tight').exists()).toBe(true)
    expect(wrapper.find('h2.ds__title').text()).toBe('项目画廊')
  })
})
