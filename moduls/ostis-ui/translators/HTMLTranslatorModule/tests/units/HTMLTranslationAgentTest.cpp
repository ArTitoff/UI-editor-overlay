/*
 * This source file is part of an OSTIS project. For the latest info, see
 * http://ostis.net Distributed under the MIT License (See accompanying file
 * COPYING.MIT or copy at http://opensource.org/licenses/MIT)
 */

#include <algorithm>
#include <string>
#include <vector>

#include <gtest/gtest.h>

#include "utils/HTMLTagMapper.hpp"

namespace htmlTranslatorRuntimeTest
{
size_t CountOccurrences(std::string const & text, std::string const & token)
{
  size_t count = 0;
  size_t position = 0;
  while ((position = text.find(token, position)) != std::string::npos)
  {
    ++count;
    position += token.size();
  }
  return count;
}

TEST(GeneratedRuntimeTest, CreatesOneActionHandlerForAllInputsAndOutputs)
{
  std::string const script = htmlTranslationModule::HTMLTagMapper::AddAgentScript(
      "btn_check", "action_check_solution", {"area_code", "area_question"}, {"list_results", "txt_status"});

  EXPECT_EQ(CountOccurrences(script, "trigger.addEventListener('click'"), 1);
  EXPECT_EQ(CountOccurrences(script, "kn.action_initiated, 'act'"), 1);
  EXPECT_EQ(CountOccurrences(script, "new ScHelper(client).getResult(action)"), 1);
  EXPECT_EQ(CountOccurrences(script, "CustomEvent"), 0);
  EXPECT_NE(script.find("const inputIDs = [\"area_code\", \"area_question\"]"), std::string::npos);
  EXPECT_NE(script.find("const outputIDs = [\"list_results\", \"txt_status\"]"), std::string::npos);
  EXPECT_NE(script.find("roleIDs.map"), std::string::npos);
  EXPECT_NE(script.find("values.forEach"), std::string::npos);
}

TEST(GeneratedRuntimeTest, RoutesNamedFieldsAndRebuildsOnlyLists)
{
  std::string const page = htmlTranslationModule::HTMLTagMapper::GetFullHTML(
      htmlTranslationModule::HTMLTagMapper::AddAgentScript(
          "btn_check", "action_check_solution", {"area_code"}, {"list_results", "list_history", "txt_status"}));

  EXPECT_NE(page.find("payload.outputs"), std::string::npos);
  EXPECT_NE(page.find("Object.prototype.hasOwnProperty.call(outputs, id)"), std::string::npos);
  EXPECT_NE(page.find("SetListItems"), std::string::npos);
  EXPECT_NE(page.find("document.createElement('li')"), std::string::npos);
  EXPECT_NE(page.find("el.replaceChildren"), std::string::npos);
  EXPECT_EQ(page.find("innerHTML"), std::string::npos);
  EXPECT_EQ(page.find("window.location.reload"), std::string::npos);
}

TEST(GeneratedRuntimeTest, UsesAsyncModuleWrapperForTopLevelAwait)
{
  std::string const script = htmlTranslationModule::HTMLTagMapper::AddAgentScript(
      "btn_check", "action_check_solution", {"area_code"}, {"txt_status"});

  EXPECT_NE(script.find("<script type=\"module\">\n(async () => {"), std::string::npos);
  EXPECT_NE(script.find("const kn = await client.resolveKeynodes"), std::string::npos);
  EXPECT_EQ(script.find("<script type=\"module\">\n(() => {"), std::string::npos);
}

TEST(GeneratedRuntimeTest, ExposesPendingSuccessAndErrorStates)
{
  std::string const script = htmlTranslationModule::HTMLTagMapper::AddAgentScript(
      "btn_ask", "action_ask_assistant", {"area_question"}, {"scroll_dialog"});

  EXPECT_NE(script.find("trigger.dataset.actionState = 'pending'"), std::string::npos);
  EXPECT_NE(script.find("trigger.dataset.actionState = 'success'"), std::string::npos);
  EXPECT_NE(script.find("trigger.dataset.actionState = 'error'"), std::string::npos);
  EXPECT_NE(script.find("if (trigger.disabled) return"), std::string::npos);
  EXPECT_NE(script.find("trigger.disabled = false"), std::string::npos);
  EXPECT_NE(script.find("if (!resultApplied && outputIDs.length)"), std::string::npos);
}
}  // namespace htmlTranslatorRuntimeTest
