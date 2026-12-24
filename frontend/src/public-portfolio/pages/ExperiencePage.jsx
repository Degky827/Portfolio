import Experience from './sections/Experience'
import Testimonials from './sections/Testimonials'
import SectionDepth from '../shared/SectionDepth'

export default function ExperiencePage() {
  return (
    <>
      <SectionDepth sectionId="experience" className="py-4 sm:py-8">
        <Experience showTestimonials={false} />
      </SectionDepth>
      <SectionDepth sectionId="testimonials" className="py-4 sm:py-8">
        <Testimonials />
      </SectionDepth>
    </>
  )
}
