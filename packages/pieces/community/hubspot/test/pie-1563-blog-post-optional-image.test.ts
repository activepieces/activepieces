import { describe, expect, it } from 'vitest'
import { createBlogPostAction } from '../src/lib/actions/create-blog-post'

describe('PIE-1563 blog post optional image/meta', () => {
    it('Featured Image URL and Meta Description are optional', () => {
        expect(createBlogPostAction.props['imageUrl'].required).toBe(false)
        expect(createBlogPostAction.props['meta'].required).toBe(false)
    })
})
