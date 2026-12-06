/*
 * This source file is part of an OSTIS project. For the latest info, see http://ostis.net
 * Distributed under the MIT License
 * (See accompanying file COPYING.MIT or copy at http://opensource.org/licenses/MIT)
 */

#include <chrono>
#include <filesystem>
#include <string>
#include <thread>

#include <sc-builder/scs_loader.hpp>
#include <sc-memory/sc_agent.hpp>
#include <sc-memory/sc_keynodes.hpp>
#include <sc-memory/sc_template.hpp>
#include <sc-memory/test/sc_test.hpp>

#include "agents/AutoRepresentationAgent.hpp"
#include "agents/HTMLTranslatorAgent.hpp"
#include "keynodes/HTMLTranslatorKeynodes.hpp"

namespace fs = std::filesystem;
using namespace htmlTranslationModule;

namespace autoRepresentationTest
{
using AutoRepresentationTest = ScMemoryTest;
auto const rootPath = fs::path(__FILE__).parent_path().parent_path();
constexpr auto WAIT_STEP = std::chrono::milliseconds(50);
constexpr auto WAIT_TIMEOUT = std::chrono::seconds(15);

std::vector<ScAddr> GetRepresentationLinks(ScAgentContext & context, ScAddr const & interfaceNode)
{
  std::vector<ScAddr> links;
  ScTemplate representationTemplate;
  representationTemplate.Quintuple(
      interfaceNode,
      ScType::VarCommonArc,
      ScType::VarNodeLink >> "_html",
      ScType::VarPermPosArc,
      HTMLTranslatorKeynodes::nrel_html_representation);
  context.SearchByTemplate(
      representationTemplate,
      [&](ScTemplateSearchResultItem const & item)
      {
        ScAddr html;
        item.Get("_html", html);
        links.push_back(html);
      });
  return links;
}

bool WaitForRepresentations(
    ScAgentContext & context,
    ScAddr const & interfaceNode,
    size_t const expectedCount)
{
  auto const deadline = std::chrono::steady_clock::now() + WAIT_TIMEOUT;
  while (std::chrono::steady_clock::now() < deadline)
  {
    if (GetRepresentationLinks(context, interfaceNode).size() >= expectedCount)
      return true;
    std::this_thread::sleep_for(WAIT_STEP);
  }
  return false;
}

ScAddr GetPropertyValueLink(ScAgentContext & context, ScAddr const & property)
{
  ScTemplate valueTemplate;
  valueTemplate.Quintuple(
      property,
      ScType::VarCommonArc,
      ScType::VarNodeLink >> "_value",
      ScType::VarPermPosArc,
      HTMLTranslatorKeynodes::nrel_ui_value);
  ScAddr valueLink;
  context.SearchByTemplate(
      valueTemplate,
      [&](ScTemplateSearchResultItem const & item)
      {
        item.Get("_value", valueLink);
        return ScTemplateSearchRequest::STOP;
      });
  return valueLink;
}

struct AgentsGuard
{
  ScAgentContext & context;

  ~AgentsGuard()
  {
    context.UnsubscribeAgent<AutoRepresentationResetAgent>(HTMLTranslatorKeynodes::concept_current_ostis_ui_model);
    context.UnsubscribeAgent<AutoRepresentationAgent>(HTMLTranslatorKeynodes::concept_current_ostis_ui_model);
    AutoRepresentationController::Instance().Stop();
    context.UnsubscribeAgent<HTMLTranslatorAgent>();
  }
};

TEST_F(AutoRepresentationTest, UpdatesActiveInterfaceAfterLinkContentChange)
{
  ScsLoader loader;
  loader.loadScsFile(*m_ctx, rootPath / "kb" / "abstract_ui_model.scs");
  loader.loadScsFile(*m_ctx, rootPath / "examples" / "ex_trigger.scs");

  m_ctx->SubscribeAgent<HTMLTranslatorAgent>();
  m_ctx->SubscribeAgent<AutoRepresentationAgent>(HTMLTranslatorKeynodes::concept_current_ostis_ui_model);
  m_ctx->SubscribeAgent<AutoRepresentationResetAgent>(HTMLTranslatorKeynodes::concept_current_ostis_ui_model);
  AgentsGuard const guard{*m_ctx};
  AutoRepresentationController::Instance().Start();

  ScAddr const interfaceNode = m_ctx->SearchElementBySystemIdentifier("ex_trigger");
  ASSERT_TRUE(interfaceNode.IsValid());
  m_ctx->GenerateConnector(
      ScType::ConstPermPosArc,
      HTMLTranslatorKeynodes::concept_current_ostis_ui_model,
      interfaceNode);

  ASSERT_TRUE(WaitForRepresentations(*m_ctx, interfaceNode, 1));

  ScAddr const property = m_ctx->SearchElementBySystemIdentifier("ex_trigger_cmp_10_text_value");
  ASSERT_TRUE(property.IsValid());
  ScAddr const valueLink = GetPropertyValueLink(*m_ctx, property);
  ASSERT_TRUE(valueLink.IsValid());

  m_ctx->SetLinkContent(valueLink, std::string("2+5"));

  ASSERT_TRUE(WaitForRepresentations(*m_ctx, interfaceNode, 2));
  auto const representations = GetRepresentationLinks(*m_ctx, interfaceNode);
  bool containsUpdatedValue = false;
  for (ScAddr const & representation : representations)
  {
    std::string html;
    m_ctx->GetLinkContent(representation, html);
    if (html.find("2+5") != std::string::npos)
      containsUpdatedValue = true;
  }
  EXPECT_TRUE(containsUpdatedValue);
}

}  // namespace autoRepresentationTest
